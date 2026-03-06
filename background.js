// Background service worker
let activeConnections = new Map();

// 保持service worker活跃
function keepAlive() {
  // 每20秒发送一次心跳
  setInterval(() => {
    if (activeConnections.size > 0) {
      console.log('Keeping service worker alive...');
    }
  }, 20000);
}

chrome.runtime.onInstalled.addListener(() => {
  console.log('Web Action Recorder installed');
  keepAlive();
});

// 监听来自content script的连接
chrome.runtime.onConnect.addListener(port => {
  const tabId = port.sender?.tab?.id;
  if (tabId) {
    activeConnections.set(tabId, port);

    port.onDisconnect.addListener(() => {
      activeConnections.delete(tabId);
    });
  }
});

// 处理消息转发
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // 转发进度消息给popup
  if (message.type === 'PLAY_PROGRESS' ||
      message.type === 'PLAY_COMPLETE' ||
      message.type === 'PLAY_STOPPED' ||
      message.type === 'PLAY_PAUSED' ||
      message.type === 'ACTION_RECORDED' ||
      message.type === 'ROUND_WAITING') {
    // 尝试发送给所有打开的popup
    chrome.runtime.sendMessage(message).catch(() => {
      // Popup未打开，忽略错误
    });
  }
  return true;
});