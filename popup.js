document.addEventListener('DOMContentLoaded', async () => {
  const btnRecord = document.getElementById('btnRecord');
  const btnStopRecord = document.getElementById('btnStopRecord');
  const btnPlay = document.getElementById('btnPlay');
  const btnPause = document.getElementById('btnPause');
  const btnReset = document.getElementById('btnReset');
  const btnMinus = document.getElementById('btnMinus');
  const btnPlus = document.getElementById('btnPlus');
  const repeatCountInput = document.getElementById('repeatCount');
  const actionDelayInput = document.getElementById('actionDelay');
  const roundDelayInput = document.getElementById('roundDelay');
  const statusDiv = document.getElementById('status');
  const actionsCountDiv = document.getElementById('actionsCount');
  const progressDiv = document.getElementById('progress');
  const versionSpan = document.getElementById('version');
  const debugLink = document.getElementById('debugLink');

  let state = {
    status: 'idle',
    actions: [],
    pausedState: null  // 保存暂停时的状态
  };
  let debugMode = false;

  // 显示版本号
  const manifest = chrome.runtime.getManifest();
  versionSpan.textContent = manifest.version;

  // 调试模式切换
  debugLink.addEventListener('click', (e) => {
    e.preventDefault();
    debugMode = !debugMode;
    debugLink.textContent = debugMode ? '关闭调试' : '调试模式';
    chrome.storage.local.set({ debugMode });

    // 通知content script切换调试模式
    sendMessage({ type: 'TOGGLE_DEBUG', enabled: debugMode });

    if (debugMode) {
      console.log('🐛 Debug mode enabled');
      alert('调试模式已开启\n请打开开发者工具(F12)查看控制台日志');
    }
  });

  // 加载调试模式状态
  const savedDebug = await chrome.storage.local.get('debugMode');
  if (savedDebug.debugMode) {
    debugMode = true;
    debugLink.textContent = '关闭调试';
  }

  // 加载保存的状态
  const saved = await chrome.storage.local.get(['recorderState', 'repeatCount', 'actionDelay', 'roundDelay']);
  if (saved.recorderState) {
    state = saved.recorderState;
    // 确保pausedState被正确加载
    if (!state.pausedState) {
      state.pausedState = null;
    }
  }
  if (saved.repeatCount) repeatCountInput.value = saved.repeatCount;
  if (saved.actionDelay) actionDelayInput.value = saved.actionDelay;
  if (saved.roundDelay) roundDelayInput.value = saved.roundDelay;

  updateUI();

  function updateUI() {
    actionsCountDiv.textContent = `已录制 ${state.actions.length} 个动作`;

    if (state.status === 'idle') {
      statusDiv.className = 'status idle';
      statusDiv.textContent = '就绪';
      btnRecord.disabled = false;
      btnStopRecord.disabled = true;
      btnPlay.disabled = state.actions.length === 0;
      btnPlay.textContent = state.pausedState ? '继续' : '播放';
      btnPause.disabled = true;
      btnReset.disabled = false;
    } else if (state.status === 'recording') {
      statusDiv.className = 'status recording';
      statusDiv.textContent = '🔴 录制中...';
      btnRecord.disabled = true;
      btnStopRecord.disabled = false;
      btnPlay.disabled = true;
      btnPause.disabled = true;
      btnReset.disabled = true;
    } else if (state.status === 'playing') {
      statusDiv.className = 'status playing';
      statusDiv.textContent = '▶️ 播放中...';
      btnRecord.disabled = true;
      btnStopRecord.disabled = true;
      btnPlay.disabled = true;
      btnPause.disabled = false;
      btnPause.textContent = '暂停';
      btnReset.disabled = true;
    } else if (state.status === 'paused') {
      statusDiv.className = 'status idle';
      statusDiv.textContent = '⏸️ 已暂停';
      btnRecord.disabled = true;
      btnStopRecord.disabled = true;
      btnPlay.disabled = false;
      btnPlay.textContent = '继续';
      btnPause.disabled = false;
      btnPause.textContent = '停止';
      btnReset.disabled = false;
    }
  }

  async function sendMessage(message) {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab) {
        console.error('No active tab found');
        return null;
      }

      // 先尝试发送消息
      try {
        const response = await chrome.tabs.sendMessage(tab.id, message);
        return response;
      } catch (error) {
        console.log('Content script not responding, attempting to inject...');

        // 如果失败，尝试注入content script
        try {
          await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            files: ['content.js']
          });

          // 等待脚本初始化
          await new Promise(resolve => setTimeout(resolve, 200));

          // 重试发送消息
          const response = await chrome.tabs.sendMessage(tab.id, message);
          return response;
        } catch (injectError) {
          console.error('Failed to inject content script:', injectError);

          // 如果是特殊页面（chrome://等），显示友好提示
          if (tab.url && (tab.url.startsWith('chrome://') ||
                          tab.url.startsWith('edge://') ||
                          tab.url.startsWith('about:') ||
                          tab.url.startsWith('chrome-extension://'))) {
            alert('无法在此类特殊页面上使用录制功能\n请切换到普通网页使用');
          } else {
            alert('页面连接失败，请刷新页面后重试');
          }
          return null;
        }
      }
    } catch (error) {
      console.error('Send message error:', error);
      return null;
    }
  }

  btnRecord.addEventListener('click', async () => {
    // 立即更新UI，给用户即时反馈
    state.status = 'recording';
    state.actions = [];
    updateUI();

    // 异步保存状态和发送消息
    chrome.storage.local.set({ recorderState: state });

    // 确保content script已经注入
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab) {
      try {
        // 先尝试发送消息，检查content script是否已经加载
        const pingResponse = await chrome.tabs.sendMessage(tab.id, { type: 'PING' });

        if (pingResponse && pingResponse.error) {
          // Content script报告扩展无效
          alert('扩展已更新，请刷新页面后重试');
          state.status = 'idle';
          updateUI();
          return;
        }
      } catch (e) {
        console.log('Content script not loaded, injecting...');
        // 如果content script未加载，手动注入
        try {
          await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            files: ['content.js']
          });
          // 等待一下让脚本初始化
          await new Promise(resolve => setTimeout(resolve, 200));
        } catch (injectError) {
          console.error('Failed to inject content script:', injectError);
          alert('无法在此页面上使用录制功能\n请确保在普通网页上使用');
          state.status = 'idle';
          updateUI();
          return;
        }
      }

      // 现在发送录制消息
      const response = await sendMessage({ type: 'START_RECORDING' });
      if (!response) {
        state.status = 'idle';
        updateUI();
      }
    }
  });

  btnStopRecord.addEventListener('click', async () => {
    // 停止录制
    const response = await sendMessage({ type: 'STOP_RECORDING' });
    if (response && response.actions) {
      state.actions = response.actions;
    }
    state.status = 'idle';
    await chrome.storage.local.set({ recorderState: state });
    updateUI();
  });

  btnPlay.addEventListener('click', async () => {
    if (state.actions.length === 0) return;

    // 立即更新UI
    state.status = 'playing';
    updateUI();
    progressDiv.style.display = 'block';

    // 检查是否是继续播放
    if (state.pausedState) {
      // 继续播放
      const pausedInfo = state.pausedState;
      progressDiv.textContent = `继续播放 (第 ${pausedInfo.currentRepeat}/${pausedInfo.totalRepeat} 轮)...`;

      const response = await sendMessage({
        type: 'RESUME_PLAYING',
        pausedState: state.pausedState
      });

      if (response && response.success) {
        state.pausedState = null;
      }
    } else {
      // 新的播放
      const repeatCount = parseInt(repeatCountInput.value) || 1;
      const actionDelay = parseInt(actionDelayInput.value) || 500;
      const roundDelay = parseInt(roundDelayInput.value) || 2000;

      progressDiv.textContent = `准备播放 (共${repeatCount}轮)...`;

      const response = await sendMessage({
        type: 'START_PLAYING',
        actions: state.actions,
        repeatCount,
        actionDelay,
        roundDelay
      });

      // 如果发送成功，立即显示初始进度
      if (response && response.success) {
        setTimeout(() => {
          if (state.status === 'playing') {
            progressDiv.textContent = `第 1/${repeatCount} 轮，准备开始...`;
          }
        }, 100);
      }
    }

    // 异步保存状态
    chrome.storage.local.set({ recorderState: state });
  });

  btnPause.addEventListener('click', async () => {
    if (state.status === 'playing') {
      // 暂停播放
      progressDiv.textContent = '⏸️ 正在暂停...';
      await sendMessage({ type: 'PAUSE_PLAYING' });
      // 状态会在收到PLAY_PAUSED消息时更新
    } else if (state.status === 'paused') {
      // 完全停止（从暂停状态）
      state.status = 'idle';
      state.pausedState = null;
      progressDiv.style.display = 'none';
      await sendMessage({ type: 'STOP_PLAYING' });
      updateUI();
      chrome.storage.local.set({ recorderState: state });
    }
  });

  btnReset.addEventListener('click', () => {
    // 重置/清除
    if (state.status === 'paused') {
      // 如果是暂停状态，先停止
      sendMessage({ type: 'STOP_PLAYING' });
    }
    state.actions = [];
    state.status = 'idle';
    state.pausedState = null;
    progressDiv.style.display = 'none';
    updateUI();

    // 异步保存
    chrome.storage.local.set({ recorderState: state });
  });

  btnMinus.addEventListener('click', () => {
    const val = parseInt(repeatCountInput.value) || 1;
    if (val > 1) {
      repeatCountInput.value = val - 1;
      chrome.storage.local.set({ repeatCount: val - 1 });
    }
  });

  btnPlus.addEventListener('click', () => {
    const val = parseInt(repeatCountInput.value) || 1;
    if (val < 999) {
      repeatCountInput.value = val + 1;
      chrome.storage.local.set({ repeatCount: val + 1 });
    }
  });

  repeatCountInput.addEventListener('change', () => {
    chrome.storage.local.set({ repeatCount: parseInt(repeatCountInput.value) || 1 });
  });

  actionDelayInput.addEventListener('change', () => {
    chrome.storage.local.set({ actionDelay: parseInt(actionDelayInput.value) || 500 });
  });

  roundDelayInput.addEventListener('change', () => {
    chrome.storage.local.set({ roundDelay: parseInt(roundDelayInput.value) || 2000 });
  });

  // 监听来自content script的消息
  chrome.runtime.onMessage.addListener((message) => {
    if (message.type === 'PLAY_PROGRESS') {
      if (message.currentAction === 0) {
        progressDiv.textContent = `第 ${message.currentRepeat}/${message.totalRepeat} 轮，准备开始...`;
      } else {
        progressDiv.textContent = `第 ${message.currentRepeat}/${message.totalRepeat} 轮，动作 ${message.currentAction}/${message.totalActions}`;
      }
    } else if (message.type === 'ROUND_WAITING') {
      progressDiv.textContent = `第 ${message.currentRepeat}/${message.totalRepeat} 轮完成，等待下一轮...`;
    } else if (message.type === 'PLAY_COMPLETE') {
      state.status = 'idle';
      state.pausedState = null;
      chrome.storage.local.set({ recorderState: state });
      progressDiv.textContent = '✅ 播放完成！';
      setTimeout(() => {
        progressDiv.style.display = 'none';
        updateUI();
      }, 1500);
    } else if (message.type === 'PLAY_STOPPED') {
      state.status = 'idle';
      state.pausedState = null;
      chrome.storage.local.set({ recorderState: state });
      progressDiv.textContent = '⏹️ 已停止播放';
      setTimeout(() => {
        progressDiv.style.display = 'none';
        updateUI();
      }, 1000);
    } else if (message.type === 'PLAY_PAUSED') {
      state.status = 'paused';
      state.pausedState = message.pausedState;
      chrome.storage.local.set({ recorderState: state });

      // 显示暂停时的详细进度
      const ps = message.pausedState;
      progressDiv.style.display = 'block';
      progressDiv.textContent = `⏸️ 已暂停 (第 ${ps.currentRepeat}/${ps.totalRepeat} 轮，动作 ${ps.currentAction}/${ps.totalActions})`;
      updateUI();
    } else if (message.type === 'ACTION_RECORDED') {
      state.actions = message.actions;
      actionsCountDiv.textContent = `已录制 ${state.actions.length} 个动作`;
    }
  });
});