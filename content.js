(() => {
  // 检查是否已经注入过，避免重复注入
  if (window.__webActionRecorderInjected) {
    console.log('Web Action Recorder already injected, skipping...');
    return;
  }
  window.__webActionRecorderInjected = true;

  console.log('🚀 Web Action Recorder content script loaded (v1.4.2)');
  console.log('📍 Current URL:', window.location.href);

  // 页面加载时清理可能存在的旧指示器
  const oldIndicator = document.getElementById('web-action-recorder-indicator');
  if (oldIndicator) {
    oldIndicator.remove();
    console.log('Removed old recording indicator');
  }

  let isRecording = false;
  let isPlaying = false;
  let isPaused = false;
  let actions = [];
  let stopRequested = false;
  let pauseRequested = false;
  let lastClickTime = 0;
  let lastInputTime = 0;
  let debugMode = false;
  let port = null;
  let isExtensionValid = true;
  let playbackState = null; // 保存播放状态以便恢复

  // 检查扩展是否仍然有效
  function checkExtensionValidity() {
    try {
      // 尝试访问chrome.runtime.id，如果扩展无效会抛出错误
      return chrome.runtime && chrome.runtime.id;
    } catch (e) {
      isExtensionValid = false;
      console.log('Extension context is invalid, cleaning up...');
      cleanup();
      return false;
    }
  }

  // 清理函数
  function cleanup() {
    // 移除所有事件监听器
    document.removeEventListener('click', handleClick, true);
    document.removeEventListener('input', handleInput, true);
    document.removeEventListener('keydown', handleKeydown, true);

    // 移除录制指示器
    removeRecordingIndicator();

    // 重置状态
    isRecording = false;
    isPlaying = false;
    isPaused = false;
    actions = [];

    // 清理标记
    delete window.__webActionRecorderInjected;
  }

  // 建立与background的持久连接
  function establishConnection() {
    if (!checkExtensionValidity()) return;

    try {
      port = chrome.runtime.connect({ name: 'content-script' });

      port.onDisconnect.addListener(() => {
        if (!checkExtensionValidity()) return;

        console.log('Connection lost, attempting to reconnect...');
        port = null;
        setTimeout(() => {
          if (isExtensionValid) {
            establishConnection();
          }
        }, 1000);
      });

      console.log('Connected to background service');
    } catch (e) {
      if (e.message && e.message.includes('Extension context invalidated')) {
        console.log('Extension was reloaded. Please refresh the page to use the new version.');
        cleanup();
        return;
      }
      console.log('Failed to connect to background:', e.message);
      setTimeout(() => {
        if (isExtensionValid) {
          establishConnection();
        }
      }, 2000);
    }
  }

  // 只有在扩展有效时才建立连接
  if (checkExtensionValidity()) {
    establishConnection();

    // 加载调试模式设置和检查录制状态
    chrome.storage.local.get(['debugMode', 'recorderState']).then(result => {
      debugMode = result.debugMode || false;
      if (debugMode) {
        console.log('🐛 Debug mode is enabled');
      }

      // 检查是否有遗留的录制状态
      if (result.recorderState) {
        const state = result.recorderState;
        // 如果状态显示正在录制但实际没有，清理状态
        if (state.status === 'recording' && !isRecording) {
          console.log('Found stale recording state, cleaning up...');
          removeRecordingIndicator();
          // 不修改storage中的状态，让popup来管理
        }
        // 如果状态不是录制中，确保没有指示器
        if (state.status !== 'recording') {
          removeRecordingIndicator();
        }
      } else {
        // 没有状态，确保没有指示器
        removeRecordingIndicator();
      }
    }).catch(() => {
      // 扩展可能已失效，忽略错误
      removeRecordingIndicator();
    });
  }

  // 安全发送消息
  function safeSendMessage(message) {
    if (!checkExtensionValidity()) return;

    try {
      chrome.runtime.sendMessage(message);
    } catch (e) {
      if (e.message && e.message.includes('Extension context invalidated')) {
        console.log('Extension was reloaded. Please refresh the page.');
        cleanup();
      } else {
        console.log('Message send failed:', e.message);
      }
    }
  }

  // 生成元素的唯一选择器
  function getSelector(element) {
    if (element.id) {
      return `#${CSS.escape(element.id)}`;
    }

    if (element.className && typeof element.className === 'string') {
      const classes = element.className.trim().split(/\s+/).filter(c => c);
      if (classes.length > 0) {
        const selector = '.' + classes.map(c => CSS.escape(c)).join('.');
        const matches = document.querySelectorAll(selector);
        if (matches.length === 1) {
          return selector;
        }
      }
    }

    // 使用路径选择器
    const path = [];
    let current = element;
    while (current && current !== document.body) {
      let selector = current.tagName.toLowerCase();
      if (current.id) {
        selector = `#${CSS.escape(current.id)}`;
        path.unshift(selector);
        break;
      }
      const parent = current.parentElement;
      if (parent) {
        const siblings = Array.from(parent.children).filter(c => c.tagName === current.tagName);
        if (siblings.length > 1) {
          const index = siblings.indexOf(current) + 1;
          selector += `:nth-of-type(${index})`;
        }
      }
      path.unshift(selector);
      current = parent;
    }
    return path.join(' > ');
  }

  // 记录点击事件
  function handleClick(e) {
    if (!isRecording) return;

    // 防抖：忽略100ms内的重复点击
    const now = Date.now();
    if (now - lastClickTime < 100) return;
    lastClickTime = now;

    const selector = getSelector(e.target);
    const action = {
      type: 'click',
      selector,
      timestamp: now,
      tagName: e.target.tagName,
      text: e.target.textContent ? e.target.textContent.substring(0, 50) : '(no text)'
    };

    // 如果是Canvas元素，记录点击坐标
    if (e.target.tagName === 'CANVAS') {
      const rect = e.target.getBoundingClientRect();
      action.canvasClick = true;
      action.offsetX = e.offsetX;
      action.offsetY = e.offsetY;
      action.clientX = e.clientX - rect.left;
      action.clientY = e.clientY - rect.top;
      action.canvasWidth = e.target.width;
      action.canvasHeight = e.target.height;
      action.boundingWidth = rect.width;
      action.boundingHeight = rect.height;
      console.log('📍 Canvas click recorded at:', action.offsetX, action.offsetY);
    }

    actions.push(action);
    if (debugMode) console.log('📝 Recorded click:', action);

    // 安全发送录制消息
    safeSendMessage({ type: 'ACTION_RECORDED', actions });
  }

  // 记录输入事件
  function handleInput(e) {
    if (!isRecording) return;

    // 防抖：输入事件节流
    const now = Date.now();
    if (now - lastInputTime < 50) return;
    lastInputTime = now;

    const selector = getSelector(e.target);
    // 更新或添加输入动作
    const lastAction = actions[actions.length - 1];
    if (lastAction && lastAction.type === 'input' && lastAction.selector === selector) {
      lastAction.value = e.target.value;
      lastAction.timestamp = now;
      console.log('📝 Updated input value:', lastAction.value);
    } else {
      const action = {
        type: 'input',
        selector,
        value: e.target.value,
        timestamp: now,
        tagName: e.target.tagName
      };
      actions.push(action);
      if (debugMode) console.log('📝 Recorded input:', action);
    }

    // 安全发送录制消息
    safeSendMessage({ type: 'ACTION_RECORDED', actions });
  }

  // 记录键盘事件（Enter, Tab等）
  function handleKeydown(e) {
    if (!isRecording) return;
    if (['Enter', 'Tab', 'Escape'].includes(e.key)) {
      const selector = getSelector(e.target);
      const action = {
        type: 'keydown',
        selector,
        key: e.key,
        timestamp: Date.now(),
        tagName: e.target.tagName
      };
      actions.push(action);
      if (debugMode) console.log('📝 Recorded keydown:', action);

      // 安全发送录制消息
      safeSendMessage({ type: 'ACTION_RECORDED', actions });
    }
  }

  // 创建点击视觉反馈
  function createClickFeedback(x, y) {
    const feedback = document.createElement('div');
    feedback.style.cssText = `
      position: fixed;
      left: ${x - 10}px;
      top: ${y - 10}px;
      width: 20px;
      height: 20px;
      border: 3px solid #ff4444;
      border-radius: 50%;
      pointer-events: none;
      z-index: 999999;
      animation: clickFeedback 0.5s ease-out forwards;
    `;

    // 添加动画样式（如果还没有）
    if (!document.getElementById('click-feedback-style')) {
      const style = document.createElement('style');
      style.id = 'click-feedback-style';
      style.textContent = `
        @keyframes clickFeedback {
          0% {
            transform: scale(0.5);
            opacity: 1;
          }
          100% {
            transform: scale(2);
            opacity: 0;
          }
        }
      `;
      document.head.appendChild(style);
    }

    document.body.appendChild(feedback);
    setTimeout(() => feedback.remove(), 500);
  }

  // 执行单个动作
  async function executeAction(action) {
    if (debugMode) {
      console.log('🎯 Executing action:', action.type, 'on selector:', action.selector);
    }

    const element = document.querySelector(action.selector);
    if (!element) {
      console.error('❌ Element not found:', action.selector);
      if (debugMode) {
        console.log('Available elements with similar selectors:',
          document.querySelectorAll(action.selector.split(' ')[0]));
      }
      return false;
    }

    if (debugMode) {
      console.log('✅ Element found:', element.tagName, element.className || element.id || '(no class/id)');
    }

    try {
      if (action.type === 'click') {
        if (debugMode) console.log('🖱️ Clicking element...');
        element.scrollIntoView({ behavior: 'smooth', block: 'center' });
        await new Promise(resolve => setTimeout(resolve, 100)); // 等待滚动完成

        // 如果是Canvas元素，使用坐标点击
        if (action.canvasClick && element.tagName === 'CANVAS') {
          console.log('🎨 Canvas click at:', action.offsetX, action.offsetY);

          const rect = element.getBoundingClientRect();

          // 计算缩放比例（处理Canvas可能被CSS缩放的情况）
          const scaleX = rect.width / action.boundingWidth;
          const scaleY = rect.height / action.boundingHeight;

          // 调整坐标
          const adjustedX = action.clientX * scaleX;
          const adjustedY = action.clientY * scaleY;

          // 创建带坐标的鼠标事件
          const mouseEventInit = {
            bubbles: true,
            cancelable: true,
            view: window,
            clientX: rect.left + adjustedX,
            clientY: rect.top + adjustedY,
            offsetX: action.offsetX,
            offsetY: action.offsetY,
            screenX: window.screenX + rect.left + adjustedX,
            screenY: window.screenY + rect.top + adjustedY,
            button: 0,
            buttons: 1,
            relatedTarget: null
          };

          // 触发完整的鼠标事件序列
          element.dispatchEvent(new MouseEvent('mouseover', mouseEventInit));
          element.dispatchEvent(new MouseEvent('mouseenter', mouseEventInit));
          element.dispatchEvent(new MouseEvent('mousemove', mouseEventInit));
          element.dispatchEvent(new MouseEvent('mousedown', mouseEventInit));
          await new Promise(resolve => setTimeout(resolve, 10));
          element.dispatchEvent(new MouseEvent('mouseup', mouseEventInit));
          element.dispatchEvent(new MouseEvent('click', mouseEventInit));

          // 也触发pointer事件（某些Canvas库使用）
          const pointerEventInit = {
            ...mouseEventInit,
            pointerId: 1,
            pointerType: 'mouse',
            isPrimary: true
          };
          element.dispatchEvent(new PointerEvent('pointerover', pointerEventInit));
          element.dispatchEvent(new PointerEvent('pointerenter', pointerEventInit));
          element.dispatchEvent(new PointerEvent('pointermove', pointerEventInit));
          element.dispatchEvent(new PointerEvent('pointerdown', pointerEventInit));
          await new Promise(resolve => setTimeout(resolve, 10));
          element.dispatchEvent(new PointerEvent('pointerup', pointerEventInit));

          // 某些Canvas应用也监听触摸事件
          const touch = new Touch({
            identifier: Date.now(),
            target: element,
            clientX: rect.left + adjustedX,
            clientY: rect.top + adjustedY,
            screenX: window.screenX + rect.left + adjustedX,
            screenY: window.screenY + rect.top + adjustedY,
            pageX: rect.left + adjustedX + window.pageXOffset,
            pageY: rect.top + adjustedY + window.pageYOffset,
            radiusX: 1,
            radiusY: 1,
            force: 1
          });

          try {
            const touchStartEvent = new TouchEvent('touchstart', {
              bubbles: true,
              cancelable: true,
              view: window,
              touches: [touch],
              targetTouches: [touch],
              changedTouches: [touch]
            });
            element.dispatchEvent(touchStartEvent);

            await new Promise(resolve => setTimeout(resolve, 10));

            const touchEndEvent = new TouchEvent('touchend', {
              bubbles: true,
              cancelable: true,
              view: window,
              touches: [],
              targetTouches: [],
              changedTouches: [touch]
            });
            element.dispatchEvent(touchEndEvent);
          } catch (e) {
            // Touch事件可能不被支持，忽略错误
            if (debugMode) console.log('Touch events not supported or failed:', e.message);
          }

          console.log('✅ Canvas click executed at adjusted position:', adjustedX, adjustedY);

          // 显示点击反馈
          createClickFeedback(rect.left + adjustedX, rect.top + adjustedY);
        } else {
          // 普通元素点击
          try {
            // 方式1: 原生click
            element.click();
            if (debugMode) console.log('  ✓ Native click executed');
          } catch (e) {
            if (debugMode) console.log('  × Native click failed:', e.message);
          }

          try {
            // 方式2: MouseEvent
            element.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, view: window }));
            element.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, view: window }));
            element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
            if (debugMode) console.log('  ✓ Mouse events dispatched');
          } catch (e) {
            if (debugMode) console.log('  × Mouse events failed:', e.message);
          }

          try {
            // 方式3: PointerEvent (现代浏览器)
            element.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
            element.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
            if (debugMode) console.log('  ✓ Pointer events dispatched');
          } catch (e) {
            if (debugMode) console.log('  × Pointer events failed:', e.message);
          }

          // 如果是button或input[type=submit/button]，可能需要触发form提交
          if (element.tagName === 'BUTTON' ||
              (element.tagName === 'INPUT' && ['submit', 'button'].includes(element.type))) {
            const form = element.closest('form');
            if (form && debugMode) {
              console.log('  📝 Element is in a form, may trigger form submission');
            }
          }
        }

        if (debugMode) console.log('✅ Click executed');
      } else if (action.type === 'input') {
        if (debugMode) console.log('⌨️ Setting input value:', action.value);
        element.focus();
        element.value = action.value;
        element.dispatchEvent(new Event('input', { bubbles: true }));
        element.dispatchEvent(new Event('change', { bubbles: true }));
        if (debugMode) console.log('✅ Input executed');
      } else if (action.type === 'keydown') {
        if (debugMode) console.log('🔤 Pressing key:', action.key);
        element.dispatchEvent(new KeyboardEvent('keydown', { key: action.key, bubbles: true }));
        element.dispatchEvent(new KeyboardEvent('keyup', { key: action.key, bubbles: true }));
        if (action.key === 'Enter') {
          element.dispatchEvent(new KeyboardEvent('keypress', { key: action.key, bubbles: true }));
        }
        if (debugMode) console.log('✅ Keypress executed');
      }
    } catch (error) {
      console.error('❌ Error executing action:', error);
      return false;
    }

    return true;
  }

  // 播放动作序列
  async function playActions(actionsToPlay, repeatCount, actionDelay, roundDelay = 2000, startFrom = null) {
    console.log('🎬 Starting/Resuming playback...');

    // 如果是继续播放
    if (startFrom) {
      console.log(`📍 Resuming from Round ${startFrom.currentRepeat}/${startFrom.totalRepeat}, Action ${startFrom.currentAction}/${startFrom.totalActions}`);
    } else {
      console.log('📊 Total actions:', actionsToPlay.length);
      console.log('🔄 Repeat count:', repeatCount);
      console.log('⏱️ Delay between actions:', actionDelay, 'ms');
      console.log('⏸️ Delay between rounds:', roundDelay, 'ms');
    }

    isPlaying = true;
    isPaused = false;
    stopRequested = false;
    pauseRequested = false;

    // 如果是继续播放，从保存的位置开始
    let startRepeat = startFrom ? startFrom.currentRepeat : 1;
    let startAction = startFrom ? startFrom.currentAction : 0;

    // 立即发送初始进度
    safeSendMessage({
      type: 'PLAY_PROGRESS',
      currentRepeat: startRepeat,
      totalRepeat: repeatCount,
      currentAction: startAction,
      totalActions: actionsToPlay.length
    });

    for (let repeat = startRepeat; repeat <= repeatCount && !stopRequested; repeat++) {
      if (debugMode) console.log(`\n📍 Round ${repeat}/${repeatCount}`);

      for (let i = startAction; i < actionsToPlay.length && !stopRequested && !pauseRequested; i++) {
        if (debugMode) console.log(`\n▶️ Action ${i + 1}/${actionsToPlay.length} (Round ${repeat})`);

        // 安全发送进度消息
        safeSendMessage({
          type: 'PLAY_PROGRESS',
          currentRepeat: repeat,
          totalRepeat: repeatCount,
          currentAction: i + 1,
          totalActions: actionsToPlay.length
        });

        const success = await executeAction(actionsToPlay[i]);
        if (!success && debugMode) {
          console.warn('⚠️ Action failed, continuing with next action...');
        }

        if (debugMode) console.log(`⏳ Waiting ${actionDelay}ms before next action...`);
        await new Promise(resolve => setTimeout(resolve, actionDelay));

        // 在动作后检查暂停
        if (pauseRequested) {
          isPaused = true;
          isPlaying = false;
          console.log('⏸️ Playback paused after action');

          // 保存当前状态（下一个要执行的动作）
          playbackState = {
            actions: actionsToPlay,
            repeatCount,
            actionDelay,
            roundDelay,
            currentRepeat: repeat,
            currentAction: i + 1,  // 下一个要执行的动作
            totalActions: actionsToPlay.length,
            totalRepeat: repeatCount
          };

          // 如果已经是最后一个动作，准备下一轮
          if (i + 1 >= actionsToPlay.length && repeat < repeatCount) {
            playbackState.currentRepeat = repeat + 1;
            playbackState.currentAction = 0;
          }

          // 发送暂停消息
          safeSendMessage({
            type: 'PLAY_PAUSED',
            pausedState: playbackState
          });
          return;
        }
      }

      // 重置下一轮的起始动作
      startAction = 0;

      if (debugMode) console.log(`✅ Round ${repeat} completed`);

      // 如果不是最后一轮，等待轮次间隔时间
      if (repeat < repeatCount && !stopRequested) {
        console.log(`⏸️ Waiting ${roundDelay}ms before next round...`);

        // 发送轮次等待消息
        safeSendMessage({
          type: 'ROUND_WAITING',
          currentRepeat: repeat,
          totalRepeat: repeatCount,
          waitTime: roundDelay
        });

        // 分段等待，以便可以响应停止或暂停请求
        const waitSegments = 10;
        const segmentTime = roundDelay / waitSegments;

        for (let i = 0; i < waitSegments && !stopRequested && !pauseRequested; i++) {
          await new Promise(resolve => setTimeout(resolve, segmentTime));
        }

        // 如果在轮次等待期间暂停
        if (pauseRequested) {
          isPaused = true;
          isPlaying = false;
          console.log('⏸️ Playback paused during round wait');

          playbackState = {
            actions: actionsToPlay,
            repeatCount,
            actionDelay,
            roundDelay,
            currentRepeat: repeat + 1,  // 下一轮
            currentAction: 0,  // 从第一个动作开始
            totalActions: actionsToPlay.length,
            totalRepeat: repeatCount
          };

          safeSendMessage({
            type: 'PLAY_PAUSED',
            pausedState: playbackState
          });
          return;
        }
      }
    }

    isPlaying = false;
    isPaused = false;
    playbackState = null;

    if (stopRequested) {
      console.log('⏹️ Playback stopped by user');
      safeSendMessage({ type: 'PLAY_STOPPED' });
    } else {
      console.log('🏁 Playback completed!');
      safeSendMessage({ type: 'PLAY_COMPLETE' });
    }
  }

  // 创建录制指示器
  function createRecordingIndicator() {
    // 先移除可能存在的旧指示器
    removeRecordingIndicator();

    const indicator = document.createElement('div');
    indicator.id = 'web-action-recorder-indicator';
    indicator.innerHTML = '🔴 录制中';
    indicator.style.cssText = `
      position: fixed;
      top: 20px;
      right: 20px;
      background: rgba(239, 83, 80, 0.9);
      color: white;
      padding: 10px 20px;
      border-radius: 20px;
      font-family: -apple-system, sans-serif;
      font-size: 14px;
      font-weight: 600;
      z-index: 999999;
      box-shadow: 0 2px 10px rgba(0,0,0,0.3);
      animation: pulse 1.5s infinite;
      pointer-events: none;
    `;

    // 添加脉动动画（如果还没有）
    if (!document.getElementById('web-action-recorder-pulse-style')) {
      const style = document.createElement('style');
      style.id = 'web-action-recorder-pulse-style';
      style.textContent = `
        @keyframes pulse {
          0% { transform: scale(1); opacity: 1; }
          50% { transform: scale(1.05); opacity: 0.9; }
          100% { transform: scale(1); opacity: 1; }
        }
      `;
      document.head.appendChild(style);
    }

    document.body.appendChild(indicator);
    console.log('Recording indicator created');
  }

  function removeRecordingIndicator() {
    const indicator = document.getElementById('web-action-recorder-indicator');
    if (indicator) {
      indicator.remove();
      console.log('Recording indicator removed');
    }
  }

  // 监听消息
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    // 检查扩展是否仍然有效
    if (!checkExtensionValidity()) {
      sendResponse({ error: 'Extension context invalid. Please refresh the page.' });
      return true;
    }

    if (debugMode) {
      console.log('📨 Received message:', message.type);
    }

    if (message.type === 'PING') {
      // 用于检查content script是否已加载
      sendResponse({ success: true });
    } else if (message.type === 'TOGGLE_DEBUG') {
      debugMode = message.enabled;
      console.log(debugMode ? '🐛 Debug mode enabled' : '📵 Debug mode disabled');
      sendResponse({ success: true });
    } else if (message.type === 'START_RECORDING') {
      console.log('🔴 Starting recording...');
      isRecording = true;
      actions = [];

      // 添加视觉指示器
      createRecordingIndicator();

      // 使用捕获阶段以确保优先级
      document.addEventListener('click', handleClick, true);
      document.addEventListener('input', handleInput, true);
      document.addEventListener('keydown', handleKeydown, true);

      console.log('✅ Recording started, listening for events');
      sendResponse({ success: true });
    } else if (message.type === 'STOP_RECORDING') {
      console.log('⏹️ Stopping recording...');
      isRecording = false;

      // 立即移除视觉指示器
      removeRecordingIndicator();

      // 移除事件监听器
      document.removeEventListener('click', handleClick, true);
      document.removeEventListener('input', handleInput, true);
      document.removeEventListener('keydown', handleKeydown, true);

      console.log('✅ Recording stopped, total actions:', actions.length);
      sendResponse({ actions });

      // 清空actions数组，避免重复发送
      actions = [];
    } else if (message.type === 'START_PLAYING') {
      console.log('▶️ Starting playback with', message.actions.length, 'actions');
      // 异步执行播放，立即响应
      playActions(message.actions, message.repeatCount, message.actionDelay, message.roundDelay);
      sendResponse({ success: true });
    } else if (message.type === 'PAUSE_PLAYING') {
      console.log('⏸️ Pause requested');
      pauseRequested = true;
      sendResponse({ success: true });
    } else if (message.type === 'RESUME_PLAYING') {
      console.log('▶️ Resume requested');
      if (message.pausedState) {
        // 从暂停的位置继续
        playActions(
          message.pausedState.actions,
          message.pausedState.repeatCount,
          message.pausedState.actionDelay,
          message.pausedState.roundDelay,
          message.pausedState
        );
      }
      sendResponse({ success: true });
    } else if (message.type === 'STOP_PLAYING') {
      console.log('⏹️ Stop requested');
      stopRequested = true;
      pauseRequested = false;
      isPaused = false;
      playbackState = null;
      sendResponse({ success: true });
    }

    // 保持消息通道开放
    return true;
  });

  // 页面卸载时清理
  window.addEventListener('beforeunload', () => {
    cleanup();
  });

  // 页面可见性改变时检查状态
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !isRecording) {
      // 页面重新可见时，如果没有录制，确保没有指示器
      const indicator = document.getElementById('web-action-recorder-indicator');
      if (indicator) {
        console.log('Page became visible, removing stale indicator');
        removeRecordingIndicator();
      }
    }
  });

  // 定期检查扩展有效性
  setInterval(() => {
    if (!checkExtensionValidity()) {
      console.log('Extension is no longer valid. Content script will stop.');
    }
  }, 30000); // 每30秒检查一次

})();