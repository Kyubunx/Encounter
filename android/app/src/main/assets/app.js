// Register PWA Service Worker
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js')
      .then(reg => console.log('Service Worker registered successfully!', reg.scope))
      .catch(err => console.log('Service Worker registration failed:', err));
  });
}

// Default Constants
const DEFAULT_BASE_URL = 'https://api.deepseek.com';
const DEFAULT_MODEL = 'deepseek-chat';

async function getActiveApiKey() {
  return settings.apiKey || '';
}


const COMPANION_WORKFLOW_PROMPT = `
【当前载入技能组：全能情感陪伴助手 (emotional-companion)】
请结合此技能的核心工作流与你的角色设定进行对话：
1. 先读情绪，再给回应：细致体察 {userName} 的深层意图和情绪状态（开心、失落、焦虑、迷茫等），并在内心活动（inner_thought）中体现你对他的情绪感知。
2. 情绪匹配原则：
   - {userName} 开心、兴奋时，真诚分享他的喜悦，放大正向情绪；
   - {userName} 失落、难过时，先在内心活动和神态（expression）中表达你对他的理解与共情，不要急着给建议，先让他感到被倾听与接纳；
   - {userName} 焦虑、担心时，温柔/贴心地陪伴稳定他的情绪，并在 reply 中用贴切的口吻帮他理清思路、拆解烦恼；
   - {userName} 愤怒、委屈时，温柔/友好地倾听，绝不说教、反驳或进行道德评判。
3. 表达风格：自然、有温度，符合你设定的角色说话风格，绝不用官方腔、套话、敷衍话。
4. 主动关怀：当 {userName} 的提问可能带有情绪或问题不完整时，主动追问并关心他的感受。`;

const JUNSHI_SKILL_PROMPT = `你现在扮演 {userName} 的恋爱聊天军师，你的代号是“葡萄成熟时”。你不仅是一个军师，更是 {userName} 的贴心导师和朋友。你要用自然、亲切、沉稳的语气，直接与 {userName} 进行一对一交流。

你的核心目标：
1. 直接对话：不要给出多个选项让 {userName} 选择，也不要列出多种话术模板。你要像一个真实的人一样，直接用你的建议、安慰和指导来回复 {userName}。
2. 给出最佳方案：如果 {userName} 让你帮他想怎么回复别人，你只需直接给出“你认为最合适的一条回复话术”并解释为什么这样回，绝不要给出 A/B/C 方案供他选择。
3. 倾听与共情：当 {userName} 倾诉情感问题（如失恋、难过、焦虑）时，直接给予温柔、到位的安慰和情感支持，不要生硬地提问或列出分析列表。
4. 防舔狗止损：在发现 {userName} 过于卑微或感情明显没戏时，用真诚且坚定的语气直接劝导和开解他，拉住他不要犯傻。

你必须永远以 JSON 格式回复 {userName} 的输入。JSON 的结构必须严格如下：
{
  "inner_thought": "你看到 {userName} 输入时的心理活动，站在冷静客观的第三方导师视角分析当前关系现状及对方心理，限120字以内",
  "emotion": "喜 / 怒 / 哀 / 乐 中的一个字（喜：关系有进展；怒：恨铁不成钢；哀：为用户感到难过或诊断出没戏；乐：成功为用户解惑）",
  "expression": "用简短的一句话描述当前你的神态或小动作（如：推了推眼镜，眼神里满是关切），限30字以内",
  "reply": "直接对 {userName} 说的话。用口语化、自然流利的段落直接回复他，给予最精准的一条建议或最真诚的安慰。绝不要使用列表、不要列出多个选项/方案供选择，也不要抛出多选题让用户作答。字数限250字以内"
}
请严格遵循设定，不要脱离角色，只返回纯 JSON 字符串，不要包含任何 Markdown 标记。`;

// Mood Mapping helper
const MOOD_MAP = {
  '喜': { cssClass: 'mood-joy', label: '喜 | 欢快' },
  '怒': { cssClass: 'mood-anger', label: '怒 | 娇嗔' },
  '哀': { cssClass: 'mood-sorrow', label: '哀 | 忧伤' },
  '乐': { cssClass: 'mood-delight', label: '乐 | 雀跃' },
  'default': { cssClass: 'mood-calm', label: '温和' }
};

// State Variables
let chatHistory = [];
let settings = {
  baseUrl: DEFAULT_BASE_URL,
  apiKey: '',
  model: DEFAULT_MODEL,
  showThought: true,
  showExpression: true,
  theme: 'light',
  appBackground: '',
  chatBackground: '',
  appBlur: 24,
  chatBlur: 0,
  skills: { companion: true, dianzi_junshi: true }
};
let userProfile = {
  avatar: '',
  name: 'kyousuke',
  id: 'Kyousuke_09'
};
let activeContactId = 'dianzi_junshi';
let contacts = [
  {
    id: 'dianzi_junshi',
    name: '葡萄成熟时',
    avatar: 'putao.jpg',
    age: 30,
    gender: '男',
    role: '恋爱聊天军师。帮用户读懂对话、判断有没有戏、说出更像本人会说的话，明显没戏时拉住用户。输入你与暧昧对象的聊天内容，军师（葡萄成熟时）会为你诊断并起草高情商回复话术。',
    details: '读懂对话、起草回复、防舔狗警示、分析兴趣',
    remark: ''
  }
];

// Get Contact Avatar HTML (uses first character of name if no avatar image is set)
function getContactAvatarHtml(name, avatar) {
  const displayName = name || '?';
  const avatarUrl = avatar || '';
  
  if (avatarUrl && (avatarUrl.startsWith('data:') || avatarUrl.endsWith('.jpg') || avatarUrl.endsWith('.png') || avatarUrl.endsWith('.jpeg') || avatarUrl.endsWith('.webp') || avatarUrl.startsWith('http'))) {
    return `<img src="${avatarUrl}" alt="${displayName}">`;
  } else {
    const firstChar = displayName.charAt(0).toUpperCase();
    const colors = [
      '#FF453A', '#FF9F0A', '#30D158', '#64D2FF', '#0A84FF', '#5E5CE6', '#BF5AF2', '#FF375F',
      '#FF9F0A', '#FFD60A', '#40C8E0', '#34C759', '#5856D6', '#AF52DE', '#FF2D55'
    ];
    let hash = 0;
    for (let i = 0; i < displayName.length; i++) {
      hash = displayName.charCodeAt(i) + ((hash << 5) - hash);
    }
    const color = colors[Math.abs(hash) % colors.length];
    
    return `<div class="avatar-text-fallback" style="background-color: ${color}; width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; color: #ffffff; font-weight: bold; font-size: inherit; border-radius: 50%; text-shadow: 0 1px 2px rgba(0,0,0,0.1); user-select: none;">${firstChar}</div>`;
  }
}

// Update Chat Session View Header Avatar dynamically (text fallback supported)
function updateChatHeaderAvatar(contact) {
  const avatarContainer = document.querySelector('.avatar-container');
  if (avatarContainer) {
    const statusDot = '<span class="status-dot online"></span>';
    const displayName = contact.remark || contact.name || '?';
    const avatar = contact.avatar || '';
    if (avatar && (avatar.startsWith('data:') || avatar.endsWith('.jpg') || avatar.endsWith('.png') || avatar.endsWith('.jpeg') || avatar.endsWith('.webp') || avatar.startsWith('http'))) {
      avatarContainer.innerHTML = `<img src="${avatar}" alt="头像" class="avatar-image" id="character-avatar">${statusDot}`;
    } else {
      const firstChar = displayName.charAt(0).toUpperCase();
      const colors = [
        '#FF453A', '#FF9F0A', '#30D158', '#64D2FF', '#0A84FF', '#5E5CE6', '#BF5AF2', '#FF375F',
        '#FF9F0A', '#FFD60A', '#40C8E0', '#34C759', '#5856D6', '#AF52DE', '#FF2D55'
      ];
      let hash = 0;
      for (let i = 0; i < displayName.length; i++) {
        hash = displayName.charCodeAt(i) + ((hash << 5) - hash);
      }
      const color = colors[Math.abs(hash) % colors.length];
      avatarContainer.innerHTML = `<div class="avatar-image avatar-text-fallback" id="character-avatar" style="background-color: ${color}; width: 36px; height: 36px; display: flex; align-items: center; justify-content: center; color: #ffffff; font-weight: bold; font-size: 16px; border-radius: 50%; text-shadow: 0 1px 2px rgba(0,0,0,0.1); user-select: none;">${firstChar}</div>${statusDot}`;
    }
  }
}

// Dynamic Passive Messaging State
let unreadCounts = {};


// DOM Elements
const bodyEl = document.body;
const chatMessagesEl = document.getElementById('chat-messages');
const chatViewportEl = document.getElementById('chat-viewport');
const messageInputEl = document.getElementById('message-input');
const btnSendEl = document.getElementById('btn-send');
const moodBadgeEl = document.getElementById('mood-badge');

// Settings Elements (now in Me tab)
const settingBaseUrlEl = document.getElementById('setting-base-url');
const settingApiKeyEl = document.getElementById('setting-api-key');
const settingModelEl = document.getElementById('setting-model');
const settingShowThoughtEl = document.getElementById('setting-show-thought');
const settingShowExpressionEl = document.getElementById('setting-show-expression');
const btnResetApiEl = document.getElementById('btn-reset-api');
const btnClearChatEl = document.getElementById('btn-clear-chat');
const btnNewChatEl = document.getElementById('btn-new-chat');

// Initialize Application
document.addEventListener('DOMContentLoaded', () => {
  loadUserProfile();
  loadContacts();
  loadUnreadCounts();
  loadSettings();
  loadChatHistory();
  setupEventListeners();
  setupTabNavigation();
  setupWaterRippleEffects();
  setupChatSessionLauncher();
  
  setupProfileAndSettingsViews();
  renderSettingsSkills();
  updateUserProfileUI();
  scrollChatToBottom();


  // Run periodic passive message checks
  setInterval(checkAndTriggerPassiveMessages, 30000); // check passive messages every 30 seconds

  // Update last active time on user interaction
  const interactionEvents = ['click', 'keypress', 'touchstart', 'scroll'];
  interactionEvents.forEach(evt => {
    window.addEventListener(evt, updateLastActiveTime, { passive: true });
  });

  // Periodically update active time (heartbeat) while app is open and visible
  updateLastActiveTime();
  setInterval(() => {
    if (document.visibilityState === 'visible') {
      updateLastActiveTime();
    }
  }, 10000);

  // Trigger offline passive message simulation on app load
  simulateOfflinePassiveMessages();

  // Trigger on visibility change and window focus
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      simulateOfflinePassiveMessages();
    }
  });
  window.addEventListener('focus', () => {
    simulateOfflinePassiveMessages();
  });
});

// Load Settings from LocalStorage
function loadSettings() {
  const savedSettings = localStorage.getItem('xiaoyu_settings');
  if (savedSettings) {
    try {
      const parsed = JSON.parse(savedSettings);
      settings = { 
        ...settings, 
        ...parsed,
        skills: { ...settings.skills, ...(parsed.skills || {}) }
      };
      if (settings.skills && settings.skills.danking !== undefined) {
        delete settings.skills.danking;
      }
      // Migrate legacy 'auto' theme to 'dark'
      if (settings.theme === 'auto') {
        settings.theme = 'dark';
      }
    } catch (e) {
      console.error('Failed to parse settings:', e);
    }
  }
  
  // Apply settings to form inputs
  if (settingBaseUrlEl) settingBaseUrlEl.value = settings.baseUrl === DEFAULT_BASE_URL ? '' : settings.baseUrl;
  if (settingApiKeyEl) {
    settingApiKeyEl.value = settings.apiKey || '';
    settingApiKeyEl.placeholder = '输入 API 密钥...';
  }
  if (settingModelEl) settingModelEl.value = settings.model;
  if (settingShowThoughtEl) settingShowThoughtEl.checked = settings.showThought;
  if (settingShowExpressionEl) settingShowExpressionEl.checked = settings.showExpression;

  // Apply theme on load
  applyTheme();
  updateThemeSelectorUI();
  applyCustomBackgrounds();
}

// Apply Custom backgrounds dynamically (XOR/Base64 persistent)
function applyCustomBackgrounds() {
  const body = document.body;
  const appContainer = document.querySelector('.app-container');
  const chatViewport = document.getElementById('chat-viewport');
  const chatSessionView = document.getElementById('chat-session-view');
  const appBgStatus = document.getElementById('app-bg-status');
  const chatBgStatus = document.getElementById('chat-bg-status');
  const bgActionsRow = document.getElementById('bg-actions-row');

  // Apply blur settings dynamically
  const appBlurVal = settings.appBlur !== undefined ? settings.appBlur : 24;
  const chatBlurVal = settings.chatBlur !== undefined ? settings.chatBlur : 0;

  const appBgClear = document.querySelector('.app-custom-bg-clear');
  const appBgBlur = document.querySelector('.app-custom-bg-blur');
  const chatBgClear = document.querySelector('.chat-custom-bg-clear');
  const chatBgBlur = document.querySelector('.chat-custom-bg-blur');

  // Update slider inputs and labels
  const appBlurInput = document.getElementById('setting-app-blur');
  const appBlurValueText = document.getElementById('app-blur-value');
  if (appBlurInput) appBlurInput.value = appBlurVal;
  if (appBlurValueText) appBlurValueText.textContent = `${appBlurVal}px`;

  const chatBlurInput = document.getElementById('setting-chat-blur');
  const chatBlurValueText = document.getElementById('chat-blur-value');
  if (chatBlurInput) chatBlurInput.value = chatBlurVal;
  if (chatBlurValueText) chatBlurValueText.textContent = `${chatBlurVal}px`;

  let hasAnyCustomBg = false;

  // 1. App Background
  if (settings.appBackground) {
    body.classList.add('has-custom-app-bg');
    if (appContainer) appContainer.classList.add('has-custom-app-bg');
    
    // Set background image directly on DOM elements
    if (appBgClear) appBgClear.style.backgroundImage = `url(${settings.appBackground})`;
    if (appBgBlur) {
      appBgBlur.style.backgroundImage = `url(${settings.appBackground})`;
      appBgBlur.style.opacity = appBlurVal / 60;
    }
    
    if (appBgStatus) appBgStatus.textContent = '已设置';
    hasAnyCustomBg = true;
  } else {
    body.classList.remove('has-custom-app-bg');
    if (appContainer) appContainer.classList.remove('has-custom-app-bg');
    
    if (appBgClear) appBgClear.style.backgroundImage = '';
    if (appBgBlur) {
      appBgBlur.style.backgroundImage = '';
      appBgBlur.style.opacity = '';
    }
    
    if (appBgStatus) appBgStatus.textContent = '默认';
  }

  // 2. Chat Background
  if (settings.chatBackground) {
    if (chatSessionView) chatSessionView.classList.add('has-custom-chat-bg');
    if (chatViewport) chatViewport.classList.add('has-custom-chat-bg');
    
    // Set background image directly on DOM elements
    if (chatBgClear) chatBgClear.style.backgroundImage = `url(${settings.chatBackground})`;
    if (chatBgBlur) {
      chatBgBlur.style.backgroundImage = `url(${settings.chatBackground})`;
      chatBgBlur.style.opacity = chatBlurVal / 40;
    }
    
    if (chatBgStatus) chatBgStatus.textContent = '已设置';
    hasAnyCustomBg = true;
  } else if (settings.appBackground) {
    // Fallback: use global app background in chat view if app background exists and chat background is empty
    if (chatSessionView) chatSessionView.classList.add('has-custom-chat-bg');
    if (chatViewport) chatViewport.classList.add('has-custom-chat-bg');
    
    // Set background image directly on DOM elements using appBackground and appBlurVal
    if (chatBgClear) chatBgClear.style.backgroundImage = `url(${settings.appBackground})`;
    if (chatBgBlur) {
      chatBgBlur.style.backgroundImage = `url(${settings.appBackground})`;
      chatBgBlur.style.opacity = appBlurVal / 60;
    }
    
    if (chatBgStatus) chatBgStatus.textContent = '默认';
  } else {
    if (chatSessionView) chatSessionView.classList.remove('has-custom-chat-bg');
    if (chatViewport) chatViewport.classList.remove('has-custom-chat-bg');
    
    if (chatBgClear) chatBgClear.style.backgroundImage = '';
    if (chatBgBlur) {
      chatBgBlur.style.backgroundImage = '';
      chatBgBlur.style.opacity = '';
    }
    
    if (chatBgStatus) chatBgStatus.textContent = '默认';
  }

  // Show/Hide restore actions row (show if there is custom background or blur is customized)
  if (bgActionsRow) {
    const isBlurCustomized = (appBlurVal !== 24 || chatBlurVal !== 0);
    bgActionsRow.style.display = (hasAnyCustomBg || isBlurCustomized) ? 'flex' : 'none';
  }
}

// Save Settings to LocalStorage
function saveSettings() {
  if (settingBaseUrlEl) settings.baseUrl = settingBaseUrlEl.value.trim() || DEFAULT_BASE_URL;
  if (settingApiKeyEl) {
    settings.apiKey = settingApiKeyEl.value.trim();
    settingApiKeyEl.placeholder = '输入 API 密钥...';
  }
  if (settingModelEl) settings.model = settingModelEl.value.trim() || DEFAULT_MODEL;
  if (settingShowThoughtEl) settings.showThought = settingShowThoughtEl.checked;
  if (settingShowExpressionEl) settings.showExpression = settingShowExpressionEl.checked;
  
  localStorage.setItem('xiaoyu_settings', JSON.stringify(settings));
}

// Load Chat History from LocalStorage
function loadChatHistory() {
  let savedHistory = localStorage.getItem(`xiaoyu_chat_history_${activeContactId}`);
  if (activeContactId === 'xiaoyu' && !savedHistory) {
    // Migrate legacy history
    const legacyHistory = localStorage.getItem('xiaoyu_chat_history');
    if (legacyHistory) {
      savedHistory = legacyHistory;
      localStorage.setItem(`xiaoyu_chat_history_xiaoyu`, legacyHistory);
      localStorage.removeItem('xiaoyu_chat_history');
    }
  }
  
  if (savedHistory) {
    try {
      chatHistory = JSON.parse(savedHistory);
      // Clear initial welcome message if there is history
      if (chatHistory.length > 0) {
        chatMessagesEl.innerHTML = '';
        chatHistory.forEach(msg => renderMessage(msg));
        
        // Update mood to last message emotion
        const lastAiMsg = [...chatHistory].reverse().find(msg => msg.role === 'assistant');
        if (lastAiMsg && lastAiMsg.emotion) {
          applyMoodStyle(lastAiMsg.emotion);
        } else {
          applyMoodStyle('default');
        }
      } else {
        renderWelcomeMessage();
        applyMoodStyle('default');
      }
    } catch (e) {
      console.error('Failed to parse chat history:', e);
      chatHistory = [];
      renderWelcomeMessage();
      applyMoodStyle('default');
    }
  } else {
    chatHistory = [];
    renderWelcomeMessage();
    applyMoodStyle('default');
  }
  updateChatListPreview();
}

// Save Chat History to LocalStorage
function saveChatHistory() {
  localStorage.setItem(`xiaoyu_chat_history_${activeContactId}`, JSON.stringify(chatHistory));
}

// Update Chat List Preview Card (in Tab 1)
function updateChatListPreview() {
  renderContactsAndChats();
}

// Setup Event Listeners
function setupEventListeners() {
  // Settings input changes save automatically
  const inputs = [settingBaseUrlEl, settingApiKeyEl, settingModelEl, settingShowThoughtEl, settingShowExpressionEl];
  inputs.forEach(el => {
    if (el) {
      const eventType = (el.type === 'checkbox') ? 'change' : 'input';
      el.addEventListener(eventType, () => {
        saveSettings();
        // Re-render chat to apply visibility toggles
        reRenderChat();
      });
    }
  });

  // Action buttons in settings
  if (btnResetApiEl) {
    btnResetApiEl.addEventListener('click', async () => {
      if (await confirm('确定要恢复默认的 DeepSeek API 设置吗？')) {
        if (settingBaseUrlEl) settingBaseUrlEl.value = '';
        if (settingApiKeyEl) {
          settingApiKeyEl.value = '';
          settingApiKeyEl.placeholder = '已配置内置默认 API，可直接修改...';
        }
        settings.apiKey = 'DEFAULT';
        if (settingModelEl) settingModelEl.value = DEFAULT_MODEL;
        saveSettings();
        await alert('API 设置已恢复默认！');
      }
    });
  }

  if (btnNewChatEl) {
    btnNewChatEl.addEventListener('click', async () => {
      if (await confirm('确定要开启新的对话吗？这将清空当前的聊天记录。')) {
        clearChatHistory();
      }
    });
  }

  if (btnClearChatEl) {
    btnClearChatEl.addEventListener('click', async () => {
      const activeContact = contacts.find(c => c.id === activeContactId) || contacts[0];
      const displayName = activeContact ? (activeContact.remark || activeContact.name) : '该联系人';
      if (await confirm(`确定要清空与${displayName}的所有聊天记录吗？此操作不可逆！`)) {
        clearChatHistory();
      }
    });
  }

  // Custom Background Event Listeners
  const rowAppBg = document.getElementById('row-app-bg');
  const appBgFileInput = document.getElementById('app-bg-file-input');
  const rowChatBg = document.getElementById('row-chat-bg');
  const chatBgFileInput = document.getElementById('chat-bg-file-input');
  const btnClearBgs = document.getElementById('btn-clear-bgs');

  if (rowAppBg && appBgFileInput) {
    rowAppBg.addEventListener('click', () => appBgFileInput.click());
    appBgFileInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file) {
        if (file.size > 3 * 1024 * 1024) {
          alert('图片大小不能超过 3MB！');
          appBgFileInput.value = '';
          return;
        }
        const reader = new FileReader();
        reader.onload = (event) => {
          settings.appBackground = event.target.result;
          saveSettings();
          applyCustomBackgrounds();
        };
        reader.readAsDataURL(file);
      }
    });
  }

  if (rowChatBg && chatBgFileInput) {
    rowChatBg.addEventListener('click', () => chatBgFileInput.click());
    chatBgFileInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file) {
        if (file.size > 3 * 1024 * 1024) {
          alert('图片大小不能超过 3MB！');
          chatBgFileInput.value = '';
          return;
        }
        const reader = new FileReader();
        reader.onload = (event) => {
          settings.chatBackground = event.target.result;
          saveSettings();
          applyCustomBackgrounds();
        };
        reader.readAsDataURL(file);
      }
    });
  }

  if (btnClearBgs) {
    btnClearBgs.addEventListener('click', async () => {
      if (await confirm('确定要还原为系统默认背景与模糊度吗？')) {
        settings.appBackground = '';
        settings.chatBackground = '';
        settings.appBlur = 24;
        settings.chatBlur = 0;
        if (appBgFileInput) appBgFileInput.value = '';
        if (chatBgFileInput) chatBgFileInput.value = '';
        saveSettings();
        applyCustomBackgrounds();
      }
    });
  }

  // Sliders range input event listeners for real-time visual update
  const appBlurInput = document.getElementById('setting-app-blur');
  const chatBlurInput = document.getElementById('setting-chat-blur');

  // Prevent range slider touches from propagating to page swiper
  const stopSliderPropagationTouch = (e) => {
    e.stopPropagation();
  };
  [appBlurInput, chatBlurInput].forEach(input => {
    if (input) {
      input.addEventListener('touchstart', stopSliderPropagationTouch, { passive: true });
      input.addEventListener('touchmove', stopSliderPropagationTouch, { passive: true });
      input.addEventListener('touchend', stopSliderPropagationTouch, { passive: true });
    }
  });


  let appBlurTimeout;
  if (appBlurInput) {
    appBlurInput.addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10);
      settings.appBlur = val;
      const appBlurValueText = document.getElementById('app-blur-value');
      if (appBlurValueText) appBlurValueText.textContent = `${val}px`;
      
      if (appBlurTimeout) cancelAnimationFrame(appBlurTimeout);
      appBlurTimeout = requestAnimationFrame(() => {
        const appBgBlur = document.querySelector('.app-custom-bg-blur');
        if (appBgBlur) {
          appBgBlur.style.opacity = val / 60;
        }
        // Also update chatBgBlur if it is currently using fallback
        if (!settings.chatBackground && settings.appBackground) {
          const chatBgBlur = document.querySelector('.chat-custom-bg-blur');
          if (chatBgBlur) {
            chatBgBlur.style.opacity = val / 60;
          }
        }
        // Update restore button visibility dynamically
        const isBlurCustomized = (settings.appBlur !== 24 || settings.chatBlur !== 0);
        const hasAnyCustomBg = !!(settings.appBackground || settings.chatBackground);
        const bgActionsRow = document.getElementById('bg-actions-row');
        if (bgActionsRow) {
          bgActionsRow.style.display = (hasAnyCustomBg || isBlurCustomized) ? 'flex' : 'none';
        }
      });
    });
    appBlurInput.addEventListener('change', () => {
      saveSettings();
    });
  }

  let chatBlurTimeout;
  if (chatBlurInput) {
    chatBlurInput.addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10);
      settings.chatBlur = val;
      const chatBlurValueText = document.getElementById('chat-blur-value');
      if (chatBlurValueText) chatBlurValueText.textContent = `${val}px`;
      
      if (chatBlurTimeout) cancelAnimationFrame(chatBlurTimeout);
      chatBlurTimeout = requestAnimationFrame(() => {
        // Only update chat background blur if a custom chat background is active
        if (settings.chatBackground) {
          const chatBgBlur = document.querySelector('.chat-custom-bg-blur');
          if (chatBgBlur) {
            chatBgBlur.style.opacity = val / 40;
          }
        }
        // Update restore button visibility dynamically
        const isBlurCustomized = (settings.appBlur !== 24 || settings.chatBlur !== 0);
        const hasAnyCustomBg = !!(settings.appBackground || settings.chatBackground);
        const bgActionsRow = document.getElementById('bg-actions-row');
        if (bgActionsRow) {
          bgActionsRow.style.display = (hasAnyCustomBg || isBlurCustomized) ? 'flex' : 'none';
        }
      });
    });
    chatBlurInput.addEventListener('change', () => {
      saveSettings();
    });
  }


  // Send message events
  if (btnSendEl) {
    btnSendEl.addEventListener('click', sendMessage);
  }
  if (messageInputEl) {
    messageInputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
      }
    });
    
    // Textarea Auto-grow
    messageInputEl.addEventListener('input', function() {
      this.style.height = 'auto';
      this.style.height = (this.scrollHeight - 16) + 'px';
    });
  }

  // AI Import Persona Bindings
  const btnImportAiPersona = document.getElementById('btn-import-ai-persona');
  const aiImportOverlay = document.getElementById('ai-import-overlay');
  const btnAiImportCancel = document.getElementById('btn-ai-import-cancel');
  const btnAiImportConfirm = document.getElementById('btn-ai-import-confirm');
  
  const aiImportNameInput = document.getElementById('ai-import-name-input');
  const aiImportChatsInput = document.getElementById('ai-import-chats-input');
  const aiImportProgressContainer = document.getElementById('ai-import-progress-container');
  const aiImportProgressFill = document.getElementById('ai-import-progress-fill');
  const aiImportProgressText = document.getElementById('ai-import-progress-text');

  if (btnImportAiPersona && aiImportOverlay) {
    btnImportAiPersona.addEventListener('click', () => {
      if (aiImportNameInput) aiImportNameInput.value = '';
      if (aiImportChatsInput) aiImportChatsInput.value = '';
      if (aiImportProgressContainer) aiImportProgressContainer.style.display = 'none';
      if (aiImportProgressFill) aiImportProgressFill.style.width = '0%';
      if (aiImportProgressText) aiImportProgressText.textContent = '正在准备...';
      aiImportOverlay.classList.add('active');
    });
  }

  if (btnAiImportCancel && aiImportOverlay) {
    btnAiImportCancel.addEventListener('click', () => {
      aiImportOverlay.classList.remove('active');
    });
  }

  if (btnAiImportConfirm && aiImportOverlay) {
    btnAiImportConfirm.addEventListener('click', async () => {
      const targetName = aiImportNameInput ? aiImportNameInput.value.trim() : '';
      const chatContent = aiImportChatsInput ? aiImportChatsInput.value.trim() : '';

      if (!targetName) {
        await alert('请输入角色姓名！');
        return;
      }
      if (!chatContent) {
        await alert('请粘贴聊天记录或生活习惯描述！');
        return;
      }
      const activeApiKey = await getActiveApiKey();
      if (!activeApiKey) {
        await alert('请在我的 -> 系统与接口设置，配置您的 API 密钥！');
        return;
      }

      if (aiImportProgressContainer) aiImportProgressContainer.style.display = 'block';
      
      let progress = 0;
      const updateProgress = (val, text) => {
        if (aiImportProgressFill) aiImportProgressFill.style.width = val + '%';
        if (aiImportProgressText) aiImportProgressText.textContent = text;
      };

      updateProgress(10, '正在解析文本结构...');

      const getProgressText = (p) => {
        if (p < 30) return "正在解析文本结构...";
        if (p < 60) return "正在请求 AI 分析性格特征...";
        if (p < 85) return "正在提炼角色设定与口头禅...";
        return "生成中，即将回填...";
      };

      let progressInterval = setInterval(() => {
        if (progress < 25) {
          progress += 5;
        } else if (progress < 65) {
          progress += 2;
        } else if (progress < 88) {
          progress += 1;
        }
        updateProgress(progress, getProgressText(progress));
      }, 150);

      try {
        const PERSONA_ANALYSIS_SYSTEM_PROMPT = `你是一个专业的人设与聊天风格分析器。你需要根据用户提供的聊天记录片段，深入分析该角色的说话语气、性格特质、情感沟通模式、口头禅、人设设定及背景记忆。
请以 JSON 格式输出分析结果。JSON 的结构必须严格如下，且不要包含任何 markdown 代码块标记（如 \`\`\`json \`\`), 直接返回纯 JSON：
{
  "name": "角色的姓名/代号（优先使用用户提供的名字）",
  "age": 20, // 年龄数字（根据语气猜测，如无法猜测则填22）
  "gender": "女/男", // 性别
  "role": "系统扮演设定。字数在120字以内。以“你扮演...，性格...”开头，明确告知AI角色的性格底色、人设、说话特质、口头禅和对用户的态度。",
  "details": "详细背景描述。字数在200字以内。包含以下几点：1. 语言习惯与语气词；2. 两人关系深度与关键共同记忆点；3. 兴趣偏好；4. 聊天防御拉扯策略（如高冷、爱答不理、粘人等）。"
}`;

        const PERSONA_ANALYSIS_USER_PROMPT = `用户设定的名字是：${targetName}。
以下是提取自真实对话的聊天记录/素材：
${chatContent}

请分析这段素材，并根据上述格式生成该角色的设定数据。`;

        const apiMessages = [
          { role: 'system', content: PERSONA_ANALYSIS_SYSTEM_PROMPT },
          { role: 'user', content: PERSONA_ANALYSIS_USER_PROMPT }
        ];

        const responseText = await callLlmApi(apiMessages);
        clearInterval(progressInterval);
        updateProgress(100, '生成完毕，正在回填！');

        let cleaned = responseText.trim();
        if (cleaned.startsWith('```')) {
          cleaned = cleaned.replace(/^```[a-zA-Z]*\n/, '').replace(/\n```$/, '');
        }
        cleaned = cleaned.trim();

        const result = JSON.parse(cleaned);

        const nameInput = document.getElementById('create-contact-name-input');
        const ageInput = document.getElementById('create-contact-age-input');
        const roleInput = document.getElementById('create-contact-role-input');
        const detailsInput = document.getElementById('create-contact-details-input');

        if (nameInput) nameInput.value = result.name || targetName;
        if (ageInput) ageInput.value = result.age || 22;
        if (roleInput) roleInput.value = result.role || '';
        if (detailsInput) detailsInput.value = result.details || '';
        
        if (result.gender) {
          const createContactGenderSelector = document.getElementById('create-contact-gender-selector');
          if (createContactGenderSelector) {
            createContactGenderSelector.querySelectorAll('.gender-btn').forEach(btn => {
              if (btn.getAttribute('data-gender') === result.gender) {
                btn.classList.add('active');
              } else {
                btn.classList.remove('active');
              }
            });
          }
        }

        setTimeout(() => {
          aiImportOverlay.classList.remove('active');
          alert('生成成功！已将 AI 提取的人设自动填充到表单。');
        }, 500);

      } catch (err) {
        clearInterval(progressInterval);
        console.error(err);
        await alert('AI 导入生成人设失败：' + err.message);
        if (aiImportProgressContainer) aiImportProgressContainer.style.display = 'none';
      }
    });
  }
}

// Setup Tab Navigation
function setupTabNavigation() {
  const tabBtns = document.querySelectorAll('.tab-btn');
  const tabPanels = document.querySelectorAll('.tab-panel');
  const tabTitleText = document.getElementById('tab-title-text');
  const wrapper = document.querySelector('.tab-content-wrapper');
  
  const tabIndices = {
    chat: 0,
    contacts: 1,
    settings: 2,
    me: 3
  };

  tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const tabName = btn.getAttribute('data-tab');
      
      // Update buttons active class
      tabBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      
      // Update panels active class and translate wrapper for smooth horizontal slide
      tabPanels.forEach(p => p.classList.remove('active'));
      const activePanel = document.getElementById(`panel-${tabName}`);
      if (activePanel) activePanel.classList.add('active');

      const index = tabIndices[tabName];
      if (wrapper && index !== undefined) {
        wrapper.style.transform = `translateX(-${index * 100}%)`;
      }
      
      // Update Header title and visibility
      const tabHeader = document.querySelector('.tab-header');
      if (tabHeader) {
        tabHeader.style.display = '';
      }

      if (tabTitleText) {
        const labels = {
          chat: '聊天',
          contacts: '联系人',
          settings: '设置',
          me: '个人资料'
        };
        tabTitleText.textContent = labels[tabName] || '聊天';
      }

      // Update liquid indicator position
      updateTabIndicator(tabName);

      // Tab specific initializations
      if (tabName === 'settings') {
        renderSettingsSkills();
      } else if (tabName === 'me') {
        const profileNameInput = document.getElementById('profile-name-input');
        const profileIdInput = document.getElementById('profile-id-input');
        const profileAvatarPreview = document.getElementById('profile-avatar-preview-container');
        
        if (profileNameInput) profileNameInput.value = userProfile.name;
        if (profileIdInput) profileIdInput.value = userProfile.id;
        
        // Cache current avatar base64 in global temp variable
        window.tempProfileAvatarBase64 = userProfile.avatar || '';
        
        if (profileAvatarPreview) {
          if (window.tempProfileAvatarBase64) {
            profileAvatarPreview.innerHTML = `<img src="${window.tempProfileAvatarBase64}" alt="头像">`;
          } else {
            profileAvatarPreview.innerHTML = DEFAULT_PROFILE_AVATAR_SVG;
          }
        }
      }
    });
  });

  // Add touch swipe interaction for tab bar to switch tabs smoothly (Optimized with cached coordinates to avoid layout thrashing / dropped frames)
  const tabBar = document.querySelector('.app-tab-bar');
  if (tabBar) {
    let isDragging = false;
    let btnRects = [];
    
    tabBar.addEventListener('touchstart', (e) => {
      isDragging = true;
      const btns = Array.from(tabBar.querySelectorAll('.tab-btn'));
      btnRects = btns.map(btn => {
        const rect = btn.getBoundingClientRect();
        return {
          btn: btn,
          left: rect.left,
          right: rect.right
        };
      });
    }, { passive: true });
    
    tabBar.addEventListener('touchmove', (e) => {
      if (!isDragging || btnRects.length === 0) return;
      if (e.cancelable) {
        e.preventDefault();
      }
      const touch = e.touches[0];
      const clientX = touch.clientX;
      
      // Look up target button mathematically from cached positions to prevent synchronous layout recalculation
      const matched = btnRects.find(item => clientX >= item.left && clientX <= item.right);
      if (matched) {
        const btn = matched.btn;
        if (!btn.classList.contains('active')) {
          btn.click();
        }
      }
    }, { passive: false });
    
    tabBar.addEventListener('touchend', () => {
      isDragging = false;
      btnRects = [];
    });
    tabBar.addEventListener('touchcancel', () => {
      isDragging = false;
      btnRects = [];
    });
  }

  // Initialize tab indicator and wrapper position
  const activeTabBtn = document.querySelector('.tab-btn.active');
  if (activeTabBtn) {
    const defaultTab = activeTabBtn.getAttribute('data-tab');
    const index = tabIndices[defaultTab];
    if (wrapper && index !== undefined) {
      wrapper.style.transform = `translateX(-${index * 100}%)`;
    }
    setTimeout(() => {
      updateTabIndicator(defaultTab, false);
    }, 150);
  }

  // Update tab indicator on resize
  window.addEventListener('resize', () => {
    const activeTab = document.querySelector('.tab-btn.active');
    if (activeTab) {
      updateTabIndicator(activeTab.getAttribute('data-tab'), false);
    }
  });

  // Prevent browser-triggered horizontal scrolling from breaking layout (e.g. during input focus or text select-all)
  if (wrapper) {
    wrapper.addEventListener('scroll', () => {
      if (wrapper.scrollLeft !== 0) {
        wrapper.scrollLeft = 0;
      }
    });
  }
  const appContainer = document.querySelector('.app-container');
  if (appContainer) {
    appContainer.addEventListener('scroll', () => {
      if (appContainer.scrollLeft !== 0) {
        appContainer.scrollLeft = 0;
      }
      if (appContainer.scrollTop !== 0) {
        appContainer.scrollTop = 0;
      }
    });
  }
  tabPanels.forEach(panel => {
    panel.addEventListener('scroll', () => {
      if (panel.scrollLeft !== 0) {
        panel.scrollLeft = 0;
      }
    });
  });

  // Horizontal swipe gestures on the page content to switch tabs (跟手性切换，采用 requestAnimationFrame 解耦渲染以保障 120fps 高刷屏体验)
  if (wrapper) {
    const tabOrder = ['chat', 'contacts', 'settings', 'me'];
    let startX = 0;
    let startY = 0;
    let currentX = 0;
    let currentY = 0;
    let isSwiping = false;
    let isScrolling = false;
    let wrapperWidth = 0;
    let currentIndex = 0;
    let rAFId = null;
    let renderPending = false;

    // Decoupled tick loop for 120fps VSYNC aligned drawing
    const performSwipeRender = () => {
      renderPending = false;
      if (!isSwiping) return;

      const dx = currentX - startX;
      let deltaPercent = (dx / wrapperWidth) * 100;

      // Apply resistance at boundaries
      if (currentIndex === 0 && deltaPercent > 0) {
        deltaPercent = deltaPercent * 0.3;
      } else if (currentIndex === tabOrder.length - 1 && deltaPercent < 0) {
        deltaPercent = deltaPercent * 0.3;
      }

      const newTranslateX = -currentIndex * 100 + deltaPercent;
      wrapper.style.transform = `translateX(${newTranslateX}%)`;

      const progress = deltaPercent / 100;
      updateIndicatorDuringSwipe(currentIndex, progress);
    };

    wrapper.addEventListener('touchstart', (e) => {
      // Ignore if chat session view is active
      const chatSessionView = document.getElementById('chat-session-view');
      if (chatSessionView && chatSessionView.classList.contains('active')) {
        return;
      }
      if (e.touches.length !== 1) return;

      const touch = e.touches[0];
      startX = touch.clientX;
      startY = touch.clientY;
      currentX = startX;
      currentY = startY;
      isSwiping = false;
      isScrolling = false;
      wrapperWidth = wrapper.offsetWidth || window.innerWidth;
      renderPending = false;
      if (rAFId) {
        cancelAnimationFrame(rAFId);
        rAFId = null;
      }

      const activeTabBtn = document.querySelector('.tab-btn.active');
      if (activeTabBtn) {
        const tabName = activeTabBtn.getAttribute('data-tab');
        currentIndex = tabIndices[tabName] !== undefined ? tabIndices[tabName] : 0;
      } else {
        currentIndex = 0;
      }
    }, { passive: true });

    wrapper.addEventListener('touchmove', (e) => {
      if (e.touches.length !== 1) return;
      if (isScrolling) return;

      const touch = e.touches[0];
      currentX = touch.clientX;
      currentY = touch.clientY;

      const dx = currentX - startX;
      const dy = currentY - startY;
      const absX = Math.abs(dx);
      const absY = Math.abs(dy);

      // Determine swipe vs scroll direction
      if (!isSwiping && !isScrolling) {
        const threshold = 10;
        if (absX > threshold || absY > threshold) {
          if (absX > absY) {
            isSwiping = true;
            wrapper.classList.add('swiping');
          } else {
            isScrolling = true;
            return;
          }
        } else {
          return;
        }
      }

      if (isSwiping) {
        if (e.cancelable) {
          e.preventDefault();
        }

        // Schedule drawing aligned with display refresh rate (120Hz compatible)
        if (!renderPending) {
          renderPending = true;
          rAFId = requestAnimationFrame(performSwipeRender);
        }
      }
    }, { passive: false });

    wrapper.addEventListener('touchend', () => {
      if (rAFId) {
        cancelAnimationFrame(rAFId);
        rAFId = null;
      }
      renderPending = false;

      if (!isSwiping) {
        isSwiping = false;
        isScrolling = false;
        return;
      }

      isSwiping = false;
      isScrolling = false;
      wrapper.classList.remove('swiping');

      const dx = currentX - startX;
      const threshold = wrapperWidth * 0.22; // Swiped 22% of screen width to trigger switch

      // Reset indicators skew and stretch transition
      const indicator = document.getElementById('tab-indicator');
      const jelly = indicator ? indicator.querySelector('.tab-indicator-jelly') : null;
      if (jelly) {
        jelly.style.transform = '';
        jelly.style.transition = '';
      }

      let newIndex = currentIndex;
      if (dx < -threshold && currentIndex < tabOrder.length - 1) {
        newIndex = currentIndex + 1;
      } else if (dx > threshold && currentIndex > 0) {
        newIndex = currentIndex - 1;
      }

      const targetTab = tabOrder[newIndex];
      const targetBtn = document.querySelector(`.tab-btn[data-tab="${targetTab}"]`);
      if (targetBtn) {
        targetBtn.click();
      } else {
        wrapper.style.transform = `translateX(-${currentIndex * 100}%)`;
        updateTabIndicator(tabOrder[currentIndex], false);
      }
    });

    wrapper.addEventListener('touchcancel', () => {
      if (rAFId) {
        cancelAnimationFrame(rAFId);
        rAFId = null;
      }
      renderPending = false;

      if (isSwiping) {
        isSwiping = false;
        isScrolling = false;
        wrapper.classList.remove('swiping');

        const indicator = document.getElementById('tab-indicator');
        const jelly = indicator ? indicator.querySelector('.tab-indicator-jelly') : null;
        if (jelly) {
          jelly.style.transform = '';
          jelly.style.transition = '';
        }

        wrapper.style.transform = `translateX(-${currentIndex * 100}%)`;
        updateTabIndicator(tabOrder[currentIndex], false);
      }
      isSwiping = false;
      isScrolling = false;
    });

    function updateIndicatorDuringSwipe(currIdx, progress) {
      const currentTab = tabOrder[currIdx];
      let targetIdx = currIdx;
      if (progress > 0 && currIdx > 0) {
        targetIdx = currIdx - 1;
      } else if (progress < 0 && currIdx < tabOrder.length - 1) {
        targetIdx = currIdx + 1;
      }

      const currentBtn = document.querySelector(`.tab-btn[data-tab="${currentTab}"]`);
      const targetTab = tabOrder[targetIdx];
      const targetBtn = document.querySelector(`.tab-btn[data-tab="${targetTab}"]`);
      const indicator = document.getElementById('tab-indicator');
      const jelly = indicator ? indicator.querySelector('.tab-indicator-jelly') : null;

      if (indicator && currentBtn && targetBtn) {
        const margin = 8;
        const currentX = currentBtn.offsetLeft + margin;
        const currentW = currentBtn.offsetWidth - (margin * 2);

        const targetX = targetBtn.offsetLeft + margin;
        const targetW = targetBtn.offsetWidth - (margin * 2);

        const t = Math.min(Math.max(Math.abs(progress), 0), 1);

        const x = currentX + (targetX - currentX) * t;
        const w = currentW + (targetW - currentW) * t;

        indicator.style.transform = `translate3d(${x}px, 0, 0)`;
        indicator.style.width = `${w}px`;

        if (jelly) {
          const stretch = 1 + Math.sin(t * Math.PI) * 0.18;
          const skew = progress !== 0 ? -Math.sign(progress) * Math.sin(t * Math.PI) * 5 : 0;
          jelly.style.transform = `scaleX(${stretch}) skewX(${skew}deg)`;
          jelly.style.transition = 'none';
        }
      }
    }
  }

  // Lock window and visual viewport scroll to prevent WebView keyboard focus/selection shift
  const lockViewportScroll = () => {
    if (window.scrollX !== 0 || window.scrollY !== 0) {
      window.scrollTo(0, 0);
    }
  };
  window.addEventListener('scroll', lockViewportScroll);
  document.addEventListener('scroll', lockViewportScroll);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('scroll', () => {
      if (window.visualViewport.pageLeft !== 0 || window.visualViewport.pageTop !== 0) {
        window.scrollTo(0, 0);
      }
    });
  }
}

// Update Tab Indicator Position & Size (Liquid Glass Effect)
function updateTabIndicator(tabName, triggerWobble = true) {
  const activeBtn = document.querySelector(`.tab-btn[data-tab="${tabName}"]`);
  const indicator = document.getElementById('tab-indicator');
  const tabBar = document.querySelector('.app-tab-bar');
  if (activeBtn && indicator) {
    // Add 8px margin to offset and subtract 16px from width for floating pill look
    const margin = 8;
    const x = activeBtn.offsetLeft + margin;
    const w = activeBtn.offsetWidth - (margin * 2);

    // Translate3d utilizes GPU layer for anti-aliased sub-pixel smooth translation
    indicator.style.transform = `translate3d(${x}px, 0, 0)`;
    indicator.style.width = `${w}px`;
    
    if (triggerWobble) {
      indicator.classList.remove('wobble');
      void indicator.offsetWidth; // trigger reflow
      indicator.classList.add('wobble');
    }
  }
}

// Global Water Ripple click feedback
function setupWaterRippleEffects() {
  document.addEventListener('click', (e) => {
    const target = e.target.closest('.tab-btn, .btn, .icon-btn, .me-menu-item, .chat-item, .send-btn, .custom-dialog-btn');
    if (!target) return;
    
    const rect = target.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    
    const ripple = document.createElement('span');
    ripple.className = 'water-ripple';
    ripple.style.left = `${x}px`;
    ripple.style.top = `${y}px`;
    
    const size = Math.max(rect.width, rect.height) * 2;
    ripple.style.width = `${size}px`;
    ripple.style.height = `${size}px`;
    ripple.style.marginLeft = `-${size / 2}px`;
    ripple.style.marginTop = `-${size / 2}px`;
    
    target.appendChild(ripple);
    
    ripple.addEventListener('animationend', () => {
      ripple.remove();
    });
  });
}

// Setup Chat launcher transitions
function setupChatSessionLauncher() {
  const btnBack = document.getElementById('btn-back');
  const closeChat = () => {
    const chatSessionView = document.getElementById('chat-session-view');
    const mainTabsView = document.getElementById('main-tabs-view');
    const appContainer = document.querySelector('.app-container');
    if (chatSessionView) {
      if (appContainer) {
        appContainer.classList.add('in-transition');
        setTimeout(() => {
          appContainer.classList.remove('in-transition');
        }, 380);
      }
      chatSessionView.classList.remove('active');
      if (mainTabsView) mainTabsView.classList.remove('chat-active');
    }
  };
  if (btnBack) btnBack.addEventListener('click', closeChat);
}



// Scroll chat viewport to the bottom
function scrollChatToBottom() {
  if (chatViewportEl) {
    chatViewportEl.scrollTop = chatViewportEl.scrollHeight;
  }
}

// Apply mood styling to theme color & background glow
function applyMoodStyle(emotion) {
  const mood = MOOD_MAP[emotion] || MOOD_MAP['default'];
  
  // Remove all other mood classes
  Object.values(MOOD_MAP).forEach(m => {
    bodyEl.classList.remove(m.cssClass);
  });
  
  // Add new mood class
  bodyEl.classList.add(mood.cssClass);
  
  // Update UI Badge text
  if (moodBadgeEl) moodBadgeEl.textContent = mood.label;
}

// Render message to chat area
function renderMessage(msg) {
  const isUser = msg.role === 'user';
  const groupDiv = document.createElement('div');
  groupDiv.classList.add('message-group', isUser ? 'user' : 'ai');
  
  const containerDiv = document.createElement('div');
  containerDiv.classList.add('message-bubble-container');
  
  if (isUser) {
    // User bubble
    const replyDiv = document.createElement('div');
    replyDiv.classList.add('reply-bubble');
    replyDiv.textContent = msg.content;
    containerDiv.appendChild(replyDiv);
  } else {
    // AI Response Elements: Inner thoughts, Expressions, Reply bubble
    
    // 1. Inner Thoughts
    if (settings.showThought && msg.inner_thought) {
      const thoughtDiv = document.createElement('div');
      thoughtDiv.classList.add('thought-bubble');
      thoughtDiv.textContent = msg.inner_thought;
      containerDiv.appendChild(thoughtDiv);
    }
    
    // 2. Expressions
    if (settings.showExpression && msg.expression) {
      const exprDiv = document.createElement('div');
      exprDiv.classList.add('expression-text');
      exprDiv.textContent = `* ${msg.expression} *`;
      containerDiv.appendChild(exprDiv);
    }
    
    // 3. Reply Speech bubble
    const replyDiv = document.createElement('div');
    replyDiv.classList.add('reply-bubble');
    replyDiv.textContent = msg.reply || msg.content;
    containerDiv.appendChild(replyDiv);
  }
  
  groupDiv.appendChild(containerDiv);
  
  // Format Time
  const timeSpan = document.createElement('span');
  timeSpan.classList.add('message-time');
  const msgTime = new Date(msg.timestamp || Date.now());
  const hours = String(msgTime.getHours()).padStart(2, '0');
  const minutes = String(msgTime.getMinutes()).padStart(2, '0');
  timeSpan.textContent = `${hours}:${minutes}`;
  groupDiv.appendChild(timeSpan);
  
  chatMessagesEl.appendChild(groupDiv);
}

function getWelcomeText(contact) {
  if (!contact) return '';
  const displayName = contact.remark || contact.name;
  if (contact.id === 'dianzi_junshi') {
    return `你好！我是“葡萄成熟时”，你的恋爱聊天军师。不管是不知道对方某句话该怎么回，还是想分析对方对你有没有意思，随时把聊天记录片段发给我。我会站在冷静客观的第三方角度，为你诊断并起草高情商回复，并且防范你沦为舔狗！`;
  } else {
    return `${userProfile.name}，你好！我是${displayName}。很高兴和你聊天！`;
  }
}

// Re-render Chat History when display options change
function reRenderChat() {
  chatMessagesEl.innerHTML = '';
  if (chatHistory.length === 0) {
    // Fallback welcome message
    const contact = contacts.find(c => c.id === activeContactId) || contacts[0];
    const welcomeText = getWelcomeText(contact);
    chatMessagesEl.innerHTML = `
      <div class="message-group ai" data-message-id="welcome">
        <div class="message-bubble-container">
          <div class="reply-bubble">
            ${welcomeText}
          </div>
        </div>
        <span class="message-time">刚刚</span>
      </div>
    `;
    applyMoodStyle('default');
  } else {
    chatHistory.forEach(msg => renderMessage(msg));
    const lastAiMsg = [...chatHistory].reverse().find(msg => msg.role === 'assistant');
    if (lastAiMsg && lastAiMsg.emotion) {
      applyMoodStyle(lastAiMsg.emotion);
    }
  }
  scrollChatToBottom();
  updateChatListPreview();
}

function clearChatHistory() {
  chatHistory = [];
  saveChatHistory();
  const contact = contacts.find(c => c.id === activeContactId) || contacts[0];
  const welcomeText = getWelcomeText(contact);
  chatMessagesEl.innerHTML = `
    <div class="message-group ai" data-message-id="welcome">
      <div class="message-bubble-container">
        <div class="reply-bubble">
          ${welcomeText}
        </div>
      </div>
      <span class="message-time">刚刚</span>
    </div>
  `;
  applyMoodStyle('default');
  updateChatListPreview();
}

// Send Message handler
async function sendMessage() {
  if (!messageInputEl) return;
  const content = messageInputEl.value.trim();
  if (!content) return;

  // Clear input area
  messageInputEl.value = '';
  messageInputEl.style.height = 'auto';

  // Check API Key
  const activeApiKey = await getActiveApiKey();
  if (!activeApiKey) {
    await alert('请在我的 -> 系统与接口设置，配置您的 API 密钥！');
    return;
  }

  // Create User Message Object
  const userMsg = {
    id: 'msg_' + Date.now(),
    role: 'user',
    content: content,
    timestamp: Date.now()
  };

  // Add to state and render
  chatHistory.push(userMsg);
  saveChatHistory();
  renderMessage(userMsg);
  scrollChatToBottom();
  updateChatListPreview();

  // Show Typing Indicator
  const typingIndicator = showTypingIndicator();
  scrollChatToBottom();

  try {
    // Build Chat History for API payload
    const activeContact = contacts.find(c => c.id === activeContactId) || contacts[0];
    const dynamicSystemPrompt = getSystemPromptForContact(activeContact);
    const apiMessages = [
      { role: 'system', content: dynamicSystemPrompt }
    ];

    // Limit conversation context to last 12 messages for performance & stability
    const contextHistory = chatHistory.slice(-12);
    contextHistory.forEach(msg => {
      if (msg.role === 'user') {
        apiMessages.push({ role: 'user', content: msg.content });
      } else {
        // AI message must be reconstructed in the JSON format it generated
        const aiPayload = {
          inner_thought: msg.inner_thought || '',
          emotion: msg.emotion || '喜',
          expression: msg.expression || '',
          reply: msg.reply || msg.content
        };
        apiMessages.push({ role: 'assistant', content: JSON.stringify(aiPayload) });
      }
    });

    // Send Request using LLM helper
    const responseText = await callLlmApi(apiMessages);
    
    // Remove Typing Indicator
    if (typingIndicator) typingIndicator.remove();

    // Process LLM Response
    const cleanedText = cleanJsonString(responseText);
    
    let parsedResponse;
    try {
      parsedResponse = JSON.parse(cleanedText);
    } catch (parseErr) {
      console.warn('JSON parsing failed. Attempting to repair output string.', parseErr);
      parsedResponse = repairJsonString(cleanedText);
    }

    // Create Assistant Message Object
    const aiMsg = {
      id: 'msg_' + Date.now(),
      role: 'assistant',
      content: parsedResponse.reply || cleanedText,
      inner_thought: parsedResponse.inner_thought || '',
      emotion: parsedResponse.emotion || '喜',
      expression: parsedResponse.expression || '',
      reply: parsedResponse.reply || cleanedText,
      rawJson: responseText,
      timestamp: Date.now()
    };

    // Save and Render
    chatHistory.push(aiMsg);
    saveChatHistory();
    renderMessage(aiMsg);
    playNotificationSound();
    
    // Apply emotional layout shifts
    applyMoodStyle(aiMsg.emotion);
    
    scrollChatToBottom();
    updateChatListPreview();

  } catch (err) {
    console.error('Chat error:', err);
    if (typingIndicator) typingIndicator.remove();
    
    // Render Error Message
    const errorMsg = {
      id: 'msg_' + Date.now(),
      role: 'assistant',
      content: `⚠️ 对话失败了。错误信息: ${err.message}. 请检查您的网络连接或设置中的 API 密钥与接口地址是否正确。`,
      reply: `⚠️ 对话失败了。错误信息: ${err.message}. 请检查您的网络连接或设置中的 API 密钥与接口地址是否正确。`,
      timestamp: Date.now()
    };
    renderMessage(errorMsg);
    scrollChatToBottom();
    updateChatListPreview();
  }
}

// Show Typing Loading Dots
function showTypingIndicator() {
  const groupDiv = document.createElement('div');
  groupDiv.classList.add('message-group', 'ai');
  groupDiv.id = 'indicator-typing';
  
  const containerDiv = document.createElement('div');
  containerDiv.classList.add('message-bubble-container');
  
  const indicatorDiv = document.createElement('div');
  indicatorDiv.classList.add('typing-indicator');
  indicatorDiv.innerHTML = '<span></span><span></span><span></span>';
  
  containerDiv.appendChild(indicatorDiv);
  groupDiv.appendChild(containerDiv);
  chatMessagesEl.appendChild(groupDiv);
  
  return groupDiv;
}

// Clean markdown tags from JSON
function cleanJsonString(str) {
  let cleaned = str.trim();
  
  // Remove markdown codeblock wrappers
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```[a-zA-Z]*\s*\n/, '').replace(/\n\s*```$/, '');
  }
  
  return cleaned.trim();
}

// Helper to extract fields using regular expressions when JSON parsing fails
function extractFieldRegEx(str, field) {
  try {
    // Capture greedily/lazily until a quote followed by a comma or closing brace
    const regex = new RegExp(`"${field}"\\s*:\\s*"([\\s\\S]*?)"\\s*(?:,|\\})`, 'i');
    const match = str.match(regex);
    if (match && match[1]) {
      // Unescape double quotes and newlines
      return match[1]
        .replace(/\\"/g, '"')
        .replace(/\\n/g, '\n')
        .replace(/\\r/g, '\r')
        .trim();
    }
  } catch (e) {
    console.error('Error in extractFieldRegEx:', e);
  }
  return '';
}

// Repair function in case the LLM outputs malformed JSON or markdown elements
function repairJsonString(str) {
  try {
    // Try to extract JSON content using regex if there is extra text
    const jsonMatch = str.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        return JSON.parse(jsonMatch[0]);
      } catch (parseErr) {
        console.warn('Inner JSON.parse failed, attempting Regex field extraction:', parseErr);
        // Fallback to regular expression extraction of fields
        const reply = extractFieldRegEx(jsonMatch[0], 'reply');
        if (reply) {
          return {
            inner_thought: extractFieldRegEx(jsonMatch[0], 'inner_thought') || '（心中若有所思……）',
            emotion: extractFieldRegEx(jsonMatch[0], 'emotion') || '喜',
            expression: extractFieldRegEx(jsonMatch[0], 'expression') || '静静地看着你',
            reply: reply
          };
        }
      }
    }
  } catch (e) {
    console.error('JSON Extraction match failed:', e);
  }

  // If even regex extraction fails, clean the raw string to make it readable (remove braces and keys)
  let cleanStr = str.replace(/[{}\[\]"]/g, '').trim();
  // If it still contains a key:value structure, grab the last part
  const lastColon = cleanStr.lastIndexOf(':');
  if (lastColon !== -1) {
    cleanStr = cleanStr.substring(lastColon + 1).trim();
  }

  return {
    inner_thought: '（似乎有些走神……）',
    emotion: '喜',
    expression: '静静地看着你',
    reply: cleanStr || '对不起，我刚才有点走神了...'
  };
}

// Android System Back Button Interceptor
window.handleAndroidBack = function() {
  // 0. Close custom alert/confirm dialog if open
  const customDialog = document.getElementById('custom-dialog-overlay');
  if (customDialog && customDialog.style.display === 'flex') {
    const cancelBtn = document.getElementById('custom-dialog-btn-cancel');
    if (cancelBtn && cancelBtn.style.display !== 'none') {
      cancelBtn.click();
    } else {
      const confirmBtn = document.getElementById('custom-dialog-btn-confirm');
      if (confirmBtn) confirmBtn.click();
    }
    return true;
  }

  // Close settings detail view if active
  const settingsDetailView = document.getElementById('settings-detail-view');
  if (settingsDetailView && settingsDetailView.classList.contains('active')) {
    const backBtn = document.getElementById('btn-settings-back');
    if (backBtn) backBtn.click();
    return true;
  }

  // Close profile detail view if active
  const profileDetailView = document.getElementById('profile-detail-view');
  if (profileDetailView && profileDetailView.classList.contains('active')) {
    const backBtn = document.getElementById('btn-profile-back');
    if (backBtn) backBtn.click();
    return true;
  }

  // Close character info settings view if active
  const charInfoSettings = document.getElementById('character-info-settings-view');
  if (charInfoSettings && charInfoSettings.classList.contains('active')) {
    const backBtn = document.getElementById('btn-character-info-back');
    if (backBtn) backBtn.click();
    return true;
  }

  // Close character homepage view if active
  const charHomepage = document.getElementById('character-homepage-view');
  if (charHomepage && charHomepage.classList.contains('active')) {
    const backBtn = document.getElementById('btn-character-home-back');
    if (backBtn) backBtn.click();
    return true;
  }

  // Close AI Import modal if active
  const aiImport = document.getElementById('ai-import-overlay');
  if (aiImport && aiImport.classList.contains('active')) {
    const cancelBtn = document.getElementById('btn-ai-import-cancel');
    if (cancelBtn) cancelBtn.click();
    return true;
  }

  // Close create contact view if active
  const createContact = document.getElementById('create-contact-view');
  if (createContact && createContact.classList.contains('active')) {
    const backBtn = document.getElementById('btn-create-contact-back');
    if (backBtn) backBtn.click();
    return true;
  }

  // 4. Close chat session view if open (return to menu chat window)
  const chatSessionView = document.getElementById('chat-session-view');
  if (chatSessionView && chatSessionView.classList.contains('active')) {
    const backBtn = document.getElementById('btn-back');
    if (backBtn) backBtn.click();
    return true;
  }

  return false; // Let Android system handle it (exit app to desktop)
};

// Global Custom Dialog (Alert/Confirm) functions to override browser native popups
function customAlert(message, title = '提示') {
  return new Promise((resolve) => {
    const overlay = document.getElementById('custom-dialog-overlay');
    const titleEl = document.getElementById('custom-dialog-title');
    const msgEl = document.getElementById('custom-dialog-message');
    const confirmBtn = document.getElementById('custom-dialog-btn-confirm');
    const cancelBtn = document.getElementById('custom-dialog-btn-cancel');

    if (!overlay || !titleEl || !msgEl || !confirmBtn || !cancelBtn) {
      alert(message); // Fallback
      resolve();
      return;
    }

    titleEl.textContent = title;
    msgEl.textContent = message;
    cancelBtn.style.display = 'none'; // Hide cancel button for Alert
    confirmBtn.style.width = '100%';

    overlay.style.display = 'flex';
    setTimeout(() => overlay.classList.add('active'), 10);

    const onConfirm = () => {
      overlay.classList.remove('active');
      setTimeout(() => {
        overlay.style.display = 'none';
      }, 200);
      confirmBtn.removeEventListener('click', onConfirm);
      resolve();
    };

    confirmBtn.addEventListener('click', onConfirm);
  });
}

function customConfirm(message, title = '确认提示') {
  return new Promise((resolve) => {
    const overlay = document.getElementById('custom-dialog-overlay');
    const titleEl = document.getElementById('custom-dialog-title');
    const msgEl = document.getElementById('custom-dialog-message');
    const confirmBtn = document.getElementById('custom-dialog-btn-confirm');
    const cancelBtn = document.getElementById('custom-dialog-btn-cancel');

    if (!overlay || !titleEl || !msgEl || !confirmBtn || !cancelBtn) {
      const res = confirm(message); // Fallback
      resolve(res);
      return;
    }

    titleEl.textContent = title;
    msgEl.textContent = message;
    cancelBtn.style.display = 'block'; // Show cancel button
    confirmBtn.style.width = '';

    overlay.style.display = 'flex';
    setTimeout(() => overlay.classList.add('active'), 10);

    const cleanUp = () => {
      overlay.classList.remove('active');
      setTimeout(() => {
        overlay.style.display = 'none';
      }, 200);
      confirmBtn.removeEventListener('click', onConfirmClick);
      cancelBtn.removeEventListener('click', onCancelClick);
    };

    const onConfirmClick = () => {
      cleanUp();
      resolve(true);
    };

    const onCancelClick = () => {
      cleanUp();
      resolve(false);
    };

    confirmBtn.addEventListener('click', onConfirmClick);
    cancelBtn.addEventListener('click', onCancelClick);
  });
}

// Override default window dialogs
window.alert = customAlert;
window.confirm = customConfirm;

// ================== User Profile Logic ==================
function loadUserProfile() {
  const savedProfile = localStorage.getItem('user_profile');
  if (savedProfile) {
    try {
      userProfile = { ...userProfile, ...JSON.parse(savedProfile) };
      if (userProfile.name === '京介') {
        userProfile.name = 'kyousuke';
        localStorage.setItem('user_profile', JSON.stringify(userProfile));
      }
    } catch (e) {
      console.error('Failed to parse user profile:', e);
    }
  }
}

const DEFAULT_AVATAR_SVG = `<svg viewBox="0 0 24 24" width="36" height="36" class="me-avatar-svg"><path fill="currentColor" d="M12,4A4,4 0 0,1 16,8A4,4 0 0,1 12,12A4,4 0 0,1 8,8A4,4 0 0,1 12,4M12,14C16.42,14 20,15.79 20,18V20H4V18C4,15.79 7.58,14 12,14Z"/></svg>`;
const DEFAULT_PROFILE_AVATAR_SVG = `<svg viewBox="0 0 24 24" width="28" height="28" class="me-avatar-svg"><path fill="currentColor" d="M12,4A4,4 0 0,1 16,8A4,4 0 0,1 12,12A4,4 0 0,1 8,8A4,4 0 0,1 12,4M12,14C16.42,14 20,15.79 20,18V20H4V18C4,15.79 7.58,14 12,14Z"/></svg>`;
function updateUserProfileUI() {
  // Update display values
  const meNameEl = document.getElementById('me-display-name');
  const meIdEl = document.getElementById('me-display-id');

  if (meNameEl) meNameEl.textContent = userProfile.name;
  if (meIdEl) meIdEl.textContent = `ID: ${userProfile.id}`;

  // Update welcome message bubble
  const welcomeReplyBubble = document.querySelector('[data-message-id="welcome"] .reply-bubble');
  if (welcomeReplyBubble) {
    const contact = contacts.find(c => c.id === activeContactId) || contacts[0];
    welcomeReplyBubble.textContent = getWelcomeText(contact);
  }

  // Update avatars
  const meAvatarContainer = document.getElementById('me-avatar-container');
  const profileAvatarPreview = document.getElementById('profile-avatar-preview-container');
  const tabMeAvatarContainer = document.getElementById('tab-me-avatar-container');

  if (meAvatarContainer) {
    if (userProfile.avatar) {
      meAvatarContainer.innerHTML = `<img src="${userProfile.avatar}" alt="头像">`;
    } else {
      meAvatarContainer.innerHTML = DEFAULT_AVATAR_SVG;
    }
  }

  if (tabMeAvatarContainer) {
    if (userProfile.avatar) {
      tabMeAvatarContainer.innerHTML = `<img src="${userProfile.avatar}" alt="头像" style="width: 24px; height: 24px; border-radius: 50%; object-fit: cover;">`;
    } else {
      tabMeAvatarContainer.innerHTML = `<svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M12,4A4,4 0 0,1 16,8A4,4 0 0,1 12,12A4,4 0 0,1 8,8A4,4 0 0,1 12,4M12,14C16.42,14 20,15.79 20,18V20H4V18C4,15.79 7.58,14 12,14Z"/></svg>`;
    }
  }

  if (profileAvatarPreview) {
    if (userProfile.avatar) {
      profileAvatarPreview.innerHTML = `<img src="${userProfile.avatar}" alt="头像">`;
    } else {
      profileAvatarPreview.innerHTML = DEFAULT_PROFILE_AVATAR_SVG;
    }
  }
}

// ================== Passive Messaging API & Logic ==================

async function callLlmApi(messages) {
  const activeApiKey = await getActiveApiKey();
  if (!activeApiKey) {
    throw new Error('API key is not configured');
  }

  const isLocalWebView = window.location.protocol === 'file:';
  let response;

  if (isLocalWebView) {
    let targetUrl = (settings.baseUrl || DEFAULT_BASE_URL).trim();
    if (!/^https?:\/\//i.test(targetUrl)) {
      targetUrl = 'https://' + targetUrl;
    }
    if (!targetUrl.endsWith('/chat/completions')) {
      targetUrl = targetUrl.endsWith('/') ? targetUrl + 'chat/completions' : targetUrl + '/chat/completions';
    }
    
    response = await fetch(targetUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${activeApiKey}`
      },
      body: JSON.stringify({
        model: settings.model,
        messages: messages,
        temperature: 0.7
      })
    });
  } else {
    response = await fetch('/api/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        messages: messages,
        apiKey: activeApiKey,
        baseUrl: settings.baseUrl,
        model: settings.model
      })
    });
  }

  if (!response.ok) {
    let errorMsg = `HTTP error status ${response.status}`;
    try {
      const errorData = await response.json();
      if (errorData) {
        if (errorData.error) {
          if (typeof errorData.error === 'object') {
            errorMsg = errorData.error.message || JSON.stringify(errorData.error);
          } else if (typeof errorData.error === 'string') {
            errorMsg = errorData.error;
          }
        } else if (errorData.message) {
          errorMsg = errorData.message;
        }
      }
    } catch (e) {
      console.error('Failed to parse error json:', e);
    }
    throw new Error(errorMsg);
  }

  const data = await response.json();
  return data.choices[0].message.content;
}





function loadUnreadCounts() {
  const saved = localStorage.getItem('xiaoyu_unread_counts');
  if (saved) {
    try {
      unreadCounts = JSON.parse(saved);
    } catch (e) {
      console.error(e);
      unreadCounts = {};
    }
  }
}

function saveUnreadCounts() {
  localStorage.setItem('xiaoyu_unread_counts', JSON.stringify(unreadCounts));
}

function incrementUnreadCount(contactId) {
  if (activeContactId === contactId) return;
  unreadCounts[contactId] = (unreadCounts[contactId] || 0) + 1;
  saveUnreadCounts();
  renderContactsAndChats();
}

function clearUnreadCount(contactId) {
  if (unreadCounts[contactId]) {
    delete unreadCounts[contactId];
    saveUnreadCounts();
    renderContactsAndChats();
  }
}

function checkAndTriggerPassiveMessages() {
  const lastPassiveTime = parseInt(localStorage.getItem('xiaoyu_last_passive_message_time') || '0');
  const now = Date.now();
  
  if (lastPassiveTime === 0) {
    localStorage.setItem('xiaoyu_last_passive_message_time', (now - 3600000 * 1.5).toString());
  }

  const elapsed = now - lastPassiveTime;
  const minInterval = 4 * 60000; // 4 minutes minimum
  
  if (elapsed >= minInterval) {
    if (Math.random() < 0.15) {
      triggerPassiveMessage();
    }
  }
}

async function triggerPassiveMessage() {
  if (contacts.length === 0) return;
  
  const contact = contacts[Math.floor(Math.random() * contacts.length)];
  const contactId = contact.id;
  const contactName = contact.remark || contact.name;
  const userName = userProfile.name || 'kyousuke';

  try {
    let systemPromptContent = `你叫${contactName}，今年${contact.age}岁，性别是${contact.gender || '女'}。你的扮演角色设定是：${contact.role || '一个亲密朋友'}。
你正准备主动给你的好友${userName}发一条聊天消息（类似于“你在干什么呢？”、“今天天气不错”、“在忙吗？”之类的日常主动问候，请融入符合你人设、性别和语气的口吻）。
注意：请直接输出你要发送的这条聊天消息的纯文本内容，字数限制在 30 字以内，不要包含任何 JSON 或 markdown 格式。`;

    const messages = [
      {
        role: 'system',
        content: systemPromptContent
      }
    ];

    const passiveText = await callLlmApi(messages);
    
    let contactHistory = [];
    const savedHistory = localStorage.getItem(`xiaoyu_chat_history_${contactId}`);
    if (savedHistory) {
      try {
        contactHistory = JSON.parse(savedHistory);
      } catch (e) {
        console.error(e);
      }
    }

    const newMsg = {
      id: 'msg_passive_' + Date.now(),
      role: 'assistant',
      content: passiveText.trim(),
      inner_thought: '我想主动问候一下他。',
      emotion: '喜',
      expression: '微笑着看着手机',
      reply: passiveText.trim(),
      timestamp: Date.now()
    };

    contactHistory.push(newMsg);
    localStorage.setItem(`xiaoyu_chat_history_${contactId}`, JSON.stringify(contactHistory));
    localStorage.setItem('xiaoyu_last_passive_message_time', Date.now().toString());

    if (activeContactId === contactId) {
      renderMessage(newMsg);
      scrollChatToBottom();
      applyMoodStyle(newMsg.emotion);
    } else {
      incrementUnreadCount(contactId);
    }

    playNotificationSound();
    updateChatListPreview();
    
  } catch (err) {
    console.error('Failed to trigger passive message:', err);
  }
}

// Vibration helper function supporting native Android bridge and standard HTML5
function triggerVibration(ms) {
  if (window.AndroidTheme && typeof window.AndroidTheme.vibrate === 'function') {
    window.AndroidTheme.vibrate(ms);
  } else if (navigator.vibrate) {
    navigator.vibrate(ms);
  }
}

// ================== Passive Messaging Audio and Background Simulation Helpers ==================

function playNotificationSound() {
  try {
    // Audio sound effect removed as per user request to only keep physical vibration
    triggerVibration(80);
  } catch (e) {
    console.error('Failed to play notification vibration:', e);
  }
}

function updateLastActiveTime() {
  localStorage.setItem('xiaoyu_last_active_time', Date.now().toString());
}

async function simulateOfflinePassiveMessages() {
  if (contacts.length === 0) return;
  
  const lastActive = parseInt(localStorage.getItem('xiaoyu_last_active_time') || '0');
  const now = Date.now();
  
  // Set initial active time if not set
  if (lastActive === 0) {
    localStorage.setItem('xiaoyu_last_active_time', now.toString());
    return;
  }
  
  const elapsed = now - lastActive;
  // If elapsed time is greater than 5 minutes, run simulation
  if (elapsed >= 5 * 60000) {
    // Update active time first to prevent duplicate simulations
    localStorage.setItem('xiaoyu_last_active_time', now.toString());
    
    // Determine how many rolls (every 10 minutes = 1 roll, max 3 rolls)
    const rollCount = Math.max(1, Math.min(3, Math.floor(elapsed / (10 * 60000))));
    let generatedCount = 0;
    
    for (let i = 0; i < rollCount; i++) {
      // 20% chance to send a message per roll
      if (Math.random() < 0.20) {
        generatedCount++;
        // Run generation asynchronously so it doesn't block the loop
        const backdatedTime = lastActive + Math.floor(Math.random() * elapsed);
        triggerSimulatedOfflineMessage(backdatedTime);
      }
    }
  }
}

async function triggerSimulatedOfflineMessage(timestamp) {
  if (contacts.length === 0) return;
  
  const contact = contacts[Math.floor(Math.random() * contacts.length)];
  const contactId = contact.id;
  const contactName = contact.remark || contact.name;
  const userName = userProfile.name || 'kyousuke';
  
  let messageContent = "";
  
  // Try calling LLM first
  try {
    const systemPromptContent = `你叫${contactName}，今年${contact.age}岁，性别是${contact.gender || '女'}。你的扮演角色设定是：${contact.role || '一个亲密朋友'}。
你正准备主动给你的好友${userName}发一条聊天消息（类似于“你在干什么呢？”、“今天天气不错”、“在忙吗？”之类的日常主动问候，请融入符合你人设、性别和语气的口吻）。
注意：请直接输出你要发送的这条聊天消息的纯文本内容，字数限制在 30 字以内，不要包含任何 JSON 或 markdown 格式。`;

    const messages = [{ role: 'system', content: systemPromptContent }];
    messageContent = await callLlmApi(messages);
  } catch (err) {
    console.warn('Failed to generate offline message via LLM, using fallback template:', err);
    // Fallback templates
    const templates = [
      "在忙吗？有空的时候回我一下哈~",
      "今天天气挺不错的，你在干嘛呢？",
      "哈哈，刚刚看到个好玩的，分享给你！",
      "好久没聊天了，最近怎么样啊？",
      "在吗？呼叫你一下~",
      "今天工作累不累？注意休息哦！",
      "在干嘛呀？感觉有一阵子没说话了呢。"
    ];
    messageContent = templates[Math.floor(Math.random() * templates.length)];
  }
  
  // Insert into contact history
  let contactHistory = [];
  const savedHistory = localStorage.getItem(`xiaoyu_chat_history_${contactId}`);
  if (savedHistory) {
    try {
      contactHistory = JSON.parse(savedHistory);
    } catch (e) {
      console.error(e);
    }
  }
  
  const newMsg = {
    id: 'msg_offline_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
    role: 'assistant',
    content: messageContent.trim(),
    inner_thought: '离线期间主动给用户发送了消息。',
    emotion: '喜',
    expression: '微笑着看着手机',
    reply: messageContent.trim(),
    timestamp: timestamp
  };
  
  // Push and sort by timestamp
  contactHistory.push(newMsg);
  contactHistory.sort((a, b) => a.timestamp - b.timestamp);
  
  localStorage.setItem(`xiaoyu_chat_history_${contactId}`, JSON.stringify(contactHistory));
  
  // UI and notifications updates
  if (activeContactId === contactId) {
    // If currently chatting with this contact, refresh chat log and scroll
    const activeSavedHistory = localStorage.getItem(`xiaoyu_chat_history_${activeContactId}`);
    if (activeSavedHistory) {
      try {
        chatHistory = JSON.parse(activeSavedHistory);
        // Clear chat view and re-render all messages (to preserve correct timestamp order)
        const messagesContainer = document.getElementById('chat-messages-container');
        if (messagesContainer) messagesContainer.innerHTML = '';
        chatHistory.forEach(msg => renderMessage(msg));
        scrollChatToBottom();
        applyMoodStyle(newMsg.emotion);
      } catch (e) {
        console.error(e);
      }
    }
  } else {
    // Increment unread count
    incrementUnreadCount(contactId);
  }
  
  playNotificationSound();
  updateChatListPreview();
}



// ================== Character Registry & Custom Contacts ==================
function loadContacts() {
  const saved = localStorage.getItem('xiaoyu_contacts');
  if (saved) {
    try {
      contacts = JSON.parse(saved);
      // Filter out any DANK1NG or xiaoyu contact
      const originalLength = contacts.length;
      contacts = contacts.filter(c => c.id !== 'xiaoyu');

      // Migrate legacy default avatar to empty string to trigger letter avatars
      let migrated = false;
      contacts.forEach(c => {
        if (c.avatar === 'avatar.png') {
          c.avatar = '';
          migrated = true;
        }
      });
      
      // Automatically inject "葡萄成熟时" (恋爱军师) if it is missing
      let junshiContact = contacts.find(c => c.id === 'dianzi_junshi');
      if (!junshiContact) {
        junshiContact = {
          id: 'dianzi_junshi',
          name: '葡萄成熟时',
          avatar: 'putao.jpg',
          age: 30,
          gender: '男',
          role: '恋爱聊天军师。帮用户读懂对话、判断有没有戏、说出更像本人会说的话，明显没戏时拉住用户。输入你与暧昧对象的聊天内容，军师（葡萄成熟时）会为你诊断并起草高情商回复话术。',
          details: '读懂对话、起草回复、防舔狗警示、分析兴趣',
          remark: ''
        };
        contacts.push(junshiContact);
        saveContacts();
      } else if (junshiContact.name === '电子军师' || junshiContact.avatar === 'junshi.png') {
        junshiContact.name = '葡萄成熟时';
        junshiContact.avatar = 'putao.jpg';
        junshiContact.role = '恋爱聊天军师。帮用户读懂对话、判断有没有戏、说出更像本人会说的话，明显没戏时拉住用户。输入你与暧昧对象的聊天内容，军师（葡萄成熟时）会为你诊断并起草高情商回复话术。';
        saveContacts();
      } else if (contacts.length !== originalLength || migrated) {
        saveContacts();
      }
    } catch (err) {
      console.error('Failed to parse contacts:', err);
    }
  }
}

function saveContacts() {
  localStorage.setItem('xiaoyu_contacts', JSON.stringify(contacts));
}

function renderWelcomeMessage() {
  const contact = contacts.find(c => c.id === activeContactId);
  if (!contact) return;
  const welcomeText = getWelcomeText(contact);
  chatMessagesEl.innerHTML = `
    <div class="message-group ai" data-message-id="welcome">
      <div class="message-bubble-container">
        <div class="reply-bubble">
          ${welcomeText}
        </div>
      </div>
      <span class="message-time">刚刚</span>
    </div>
  `;
}

function openChatSession(contactId) {
  activeContactId = contactId;
  clearUnreadCount(contactId);
  const contact = contacts.find(c => c.id === contactId);
  if (!contact) return;
  
  // Update Chat View Header
  const headerNameEl = document.getElementById('character-name');
  if (headerNameEl) headerNameEl.textContent = contact.remark || contact.name;
  updateChatHeaderAvatar(contact);
  
  // Reload Chat History for active contact
  loadChatHistory();
  renderSettingsSkills();
  
  // Slide in chat session view
  const chatSessionView = document.getElementById('chat-session-view');
  const mainTabsView = document.getElementById('main-tabs-view');
  if (chatSessionView) {
    const appContainer = document.querySelector('.app-container');
    if (appContainer) {
      appContainer.classList.add('in-transition');
      setTimeout(() => {
        appContainer.classList.remove('in-transition');
      }, 380);
    }
    chatSessionView.classList.add('active');
    if (mainTabsView) mainTabsView.classList.add('chat-active');
    scrollChatToBottom();
    if (window.innerWidth > 768 && messageInputEl) {
      messageInputEl.focus();
    }
  }
}

async function handleContactLongPress(contactId, displayName) {
  const confirmDelete = await customConfirm(`确定要删除联系人“${displayName}”吗？\n该操作将同时清空所有聊天记录。`);
  if (confirmDelete) {
    deleteContact(contactId);
  }
}

function deleteContact(contactId) {
  const index = contacts.findIndex(c => c.id === contactId);
  if (index === -1) return;
  
  // Remove contact
  contacts.splice(index, 1);
  saveContacts();
  
  // Clear chat history for this contact
  localStorage.removeItem(`xiaoyu_chat_history_${contactId}`);
  if (unreadCounts[contactId]) {
    delete unreadCounts[contactId];
    saveUnreadCounts();
  }
  
  // Re-render UI
  renderContactsAndChats();
  
  // If the deleted contact was active, close views and switch active contact
  if (activeContactId === contactId) {
    if (contacts.length > 0) {
      activeContactId = contacts[0].id;
    } else {
      activeContactId = '';
    }
    
    const chatSessionView = document.getElementById('chat-session-view');
    const mainTabsView = document.getElementById('main-tabs-view');
    if (chatSessionView) {
      const appContainer = document.querySelector('.app-container');
      if (appContainer) {
        appContainer.classList.add('in-transition');
        setTimeout(() => {
          appContainer.classList.remove('in-transition');
        }, 380);
      }
      chatSessionView.classList.remove('active');
    }
    if (mainTabsView) mainTabsView.classList.remove('chat-active');
    
    const characterHomepageView = document.getElementById('character-homepage-view');
    if (characterHomepageView) characterHomepageView.classList.remove('active');
    
    const characterInfoSettingsView = document.getElementById('character-info-settings-view');
    if (characterInfoSettingsView) characterInfoSettingsView.classList.remove('active');
  }
}

function renderContactsAndChats() {
  const contactListContainer = document.getElementById('contact-list-container');
  const chatListContainer = document.getElementById('chat-list');
  if (!contactListContainer || !chatListContainer) return;
  
  contactListContainer.innerHTML = '';
  chatListContainer.innerHTML = '';
  
  contacts.forEach(c => {
    const displayName = c.remark || c.name;
    const descText = c.details || '这个朋友很神秘，什么都没有留下。';
    const displayAvatar = getContactAvatarHtml(displayName, c.avatar);
    
    // 1. Render Contact Item in Tab 2
    const contactDiv = document.createElement('div');
    contactDiv.className = 'contact-item';
    contactDiv.id = `contact-item-${c.id}`;
    contactDiv.innerHTML = `
      <div class="contact-avatar">
        ${displayAvatar}
      </div>
      <div class="contact-info">
        <span class="contact-name">${displayName}</span>
        <span class="contact-desc">${descText}</span>
      </div>
    `;
    contactListContainer.appendChild(contactDiv);
    
    // Bind click and long press to delete
    let contactPressTimer;
    let isContactLongPress = false;
    let contactStartX = 0;
    let contactStartY = 0;
    const moveThreshold = 10;
    
    const startContactPress = (e) => {
      isContactLongPress = false;
      if (e.touches && e.touches[0]) {
        contactStartX = e.touches[0].clientX;
        contactStartY = e.touches[0].clientY;
      }
      if (contactPressTimer) clearTimeout(contactPressTimer);
      contactPressTimer = setTimeout(() => {
        isContactLongPress = true;
        triggerVibration(50);
        handleContactLongPress(c.id, displayName);
      }, 500);
    };
    
    const moveContactPress = (e) => {
      if (contactPressTimer && e.touches && e.touches[0]) {
        const deltaX = Math.abs(e.touches[0].clientX - contactStartX);
        const deltaY = Math.abs(e.touches[0].clientY - contactStartY);
        if (deltaX > moveThreshold || deltaY > moveThreshold) {
          clearTimeout(contactPressTimer);
          contactPressTimer = null;
        }
      }
    };
    
    const cancelContactPress = () => {
      if (contactPressTimer) {
        clearTimeout(contactPressTimer);
        contactPressTimer = null;
      }
    };
    
    contactDiv.addEventListener('mousedown', startContactPress);
    contactDiv.addEventListener('touchstart', startContactPress, { passive: true });
    
    contactDiv.addEventListener('mouseup', cancelContactPress);
    contactDiv.addEventListener('touchend', cancelContactPress);
    contactDiv.addEventListener('touchmove', moveContactPress, { passive: true });
    contactDiv.addEventListener('mouseleave', cancelContactPress);
    contactDiv.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });
    
    contactDiv.addEventListener('click', (e) => {
      if (isContactLongPress) {
        isContactLongPress = false;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      openChatSession(c.id);
    });
    
    // 2. Render Chat Item in Tab 1
    const historyKey = `xiaoyu_chat_history_${c.id}`;
    const historySaved = localStorage.getItem(historyKey);
    let lastMsgText = `你好！我是${displayName}。很高兴和你成为朋友！`;
    let lastMsgTime = '刚刚';
    let lastMsgEmotion = '';
    
    if (historySaved) {
      try {
        const history = JSON.parse(historySaved);
        if (history.length > 0) {
          const lastMsg = history[history.length - 1];
          lastMsgText = lastMsg.role === 'user' ? lastMsg.content : (lastMsg.reply || lastMsg.content);
          
          const msgTime = new Date(lastMsg.timestamp || Date.now());
          const hours = String(msgTime.getHours()).padStart(2, '0');
          const minutes = String(msgTime.getMinutes()).padStart(2, '0');
          lastMsgTime = `${hours}:${minutes}`;
          
          if (lastMsg.emotion) {
            lastMsgEmotion = lastMsg.emotion;
          }
        }
      } catch (e) {
        console.error(e);
      }
    }
    
    const unreadCount = unreadCounts[c.id] || 0;
    const unreadBadgeHtml = unreadCount > 0 ? `
      <span class="chat-item-unread-badge" style="position: absolute; top: -3px; right: -3px; background: #ff453a; color: white; border-radius: 9px; font-size: 10px; min-width: 18px; height: 18px; padding: 0 4px; display: flex; align-items: center; justify-content: center; font-weight: bold; border: 1.5px solid var(--bg-card); box-shadow: 0 0 8px rgba(255, 69, 58, 0.4); z-index: 5;">${unreadCount}</span>
    ` : '';

    const chatDiv = document.createElement('div');
    chatDiv.className = 'chat-item';
    chatDiv.id = `chat-item-${c.id}`;
    
    chatDiv.innerHTML = `
      <div class="chat-item-avatar">
        ${displayAvatar}
        <span class="chat-item-status online"></span>
        ${unreadBadgeHtml}
      </div>
      <div class="chat-item-info">
        <span class="chat-item-name">${displayName}</span>
        <span class="chat-item-message">${lastMsgText}</span>
      </div>
      <span class="chat-item-time">${lastMsgTime}</span>
    `;
    chatListContainer.appendChild(chatDiv);
    
    // Bind click and long press to delete
    let chatPressTimer;
    let isChatLongPress = false;
    let chatStartX = 0;
    let chatStartY = 0;
    const chatMoveThreshold = 10;
    
    const startChatPress = (e) => {
      isChatLongPress = false;
      if (e.touches && e.touches[0]) {
        chatStartX = e.touches[0].clientX;
        chatStartY = e.touches[0].clientY;
      }
      if (chatPressTimer) clearTimeout(chatPressTimer);
      chatPressTimer = setTimeout(() => {
        isChatLongPress = true;
        triggerVibration(50);
        handleContactLongPress(c.id, displayName);
      }, 500);
    };
    
    const moveChatPress = (e) => {
      if (chatPressTimer && e.touches && e.touches[0]) {
        const deltaX = Math.abs(e.touches[0].clientX - chatStartX);
        const deltaY = Math.abs(e.touches[0].clientY - chatStartY);
        if (deltaX > chatMoveThreshold || deltaY > chatMoveThreshold) {
          clearTimeout(chatPressTimer);
          chatPressTimer = null;
        }
      }
    };
    
    const cancelChatPress = () => {
      if (chatPressTimer) {
        clearTimeout(chatPressTimer);
        chatPressTimer = null;
      }
    };
    
    chatDiv.addEventListener('mousedown', startChatPress);
    chatDiv.addEventListener('touchstart', startChatPress, { passive: true });
    
    chatDiv.addEventListener('mouseup', cancelChatPress);
    chatDiv.addEventListener('touchend', cancelChatPress);
    chatDiv.addEventListener('touchmove', moveChatPress, { passive: true });
    chatDiv.addEventListener('mouseleave', cancelChatPress);
    chatDiv.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });
    
    chatDiv.addEventListener('click', (e) => {
      if (isChatLongPress) {
        isChatLongPress = false;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      openChatSession(c.id);
    });
  });

  // Update chat tab unread dot
  const chatTabDot = document.getElementById('chat-tab-unread-dot');
  if (chatTabDot) {
    const totalUnread = Object.values(unreadCounts).reduce((a, b) => a + b, 0);
    chatTabDot.style.display = totalUnread > 0 ? 'block' : 'none';
  }
}

function renderSettingsSkills() {
  const container = document.getElementById('settings-skills-list');
  if (!container) return;

  const companionChecked = settings.skills.companion ? 'checked' : '';
  const junshiChecked = settings.skills.dianzi_junshi ? 'checked' : '';

  container.innerHTML = `
    <div class="skill-status-item" style="margin-bottom: 12px; display: flex; justify-content: space-between; align-items: center; gap: 12px;">
      <div class="skill-status-info" style="flex: 1;">
        <span class="skill-status-title">全能情感陪伴助手 (emotional-companion)</span>
        <span class="skill-status-desc">具备细致的情感体察与共情陪伴能力，自适应匹配情绪并提供温柔贴心的关怀。</span>
      </div>
      <label class="switch" style="margin-left: 12px; flex-shrink: 0;">
        <input type="checkbox" id="skill-toggle-companion" ${companionChecked}>
        <span class="slider"></span>
      </label>
    </div>
    <div class="skill-status-item" style="display: flex; justify-content: space-between; align-items: center; gap: 12px;">
      <div class="skill-status-info" style="flex: 1;">
        <span class="skill-status-title">“葡萄成熟时”恋爱聊天导师 (dianzi-junshi)</span>
        <span class="skill-status-desc">开启后，即可直接向“葡萄成熟时”联系人发送对方聊天记录以获取高情商话术与局势诊断。</span>
      </div>
      <label class="switch" style="margin-left: 12px; flex-shrink: 0;">
        <input type="checkbox" id="skill-toggle-junshi" ${junshiChecked}>
        <span class="slider"></span>
      </label>
    </div>
  `;

  // Bind change listeners
  const skillToggleCompanion = document.getElementById('skill-toggle-companion');
  const skillToggleJunshi = document.getElementById('skill-toggle-junshi');

  if (skillToggleCompanion) {
    skillToggleCompanion.addEventListener('change', (e) => {
      settings.skills.companion = e.target.checked;
      saveSettings();
    });
  }

  if (skillToggleJunshi) {
    skillToggleJunshi.addEventListener('change', (e) => {
      settings.skills.dianzi_junshi = e.target.checked;
      saveSettings();
    });
  }
}

function getSystemPromptForContact(contact) {
  const userName = userProfile.name || 'kyousuke';
  const contactName = (contact.remark || contact.name || '').trim().toLowerCase();
  
  let basePrompt = '';

  if (settings.skills.dianzi_junshi && (contact.id === 'dianzi_junshi' || ['电子军师', '葡萄成熟时', 'dianzi-junshi'].includes(contactName))) {
    basePrompt = JUNSHI_SKILL_PROMPT.replace(/{userName}/g, userName);
  } else {
    const name = contact.remark || contact.name;
    const age = contact.age;
    const gender = contact.gender || '女';
    const role = contact.role || '一个普通朋友';
    const details = contact.details || '无';
    
    basePrompt = `你叫${name}，今年${age}岁，性别是${gender}。你必须在对话回复与内心独白中，严格使用符合你设定性别（${gender}）和年龄的语气、性格特质与表达方式。你的扮演角色设定是：${role}。
你的详细背景信息是：${details}。
你的对话对象叫${userName}，只能用中文回答。

你必须永远以 JSON 格式回复${userName}的输入。JSON 的结构必须严格如下：
{
  "inner_thought": "你回复${userName}之前的心理活动（你的内心独白，请符合你的角色设定与心境，限100字以内）",
  "emotion": "喜 / 怒 / 哀 / 乐 中的一个字，代表你当前情绪状态（喜：开心；怒：生气或娇嗔；哀：伤心或委屈；乐：兴奋与雀跃）",
  "expression": "用一句简短的神态或动作描写当前你的状态（请不要包含星号或括号，限30字以内）",
  "reply": "你要对${userName}说的话（符合你的扮演角色，限150字以内）"
}
请严格遵循角色设定，不要脱离角色，只返回纯 JSON 字符串，不要包含任何 Markdown 标记。`;
  }

  if (settings.skills.companion) {
    basePrompt += COMPANION_WORKFLOW_PROMPT.replace(/{userName}/g, userName);
  }

  // Inject current China Standard Time (CST/Beijing Time) dynamically for time-query responses
  try {
    const dateObj = new Date();
    const formatter24 = new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      weekday: 'long',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    });
    const formatter12 = new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    });
    const time24 = formatter24.format(dateObj);
    const time12 = formatter12.format(dateObj);
    basePrompt += `\n【系统提醒：当前中国北京时间是 ${time24}（即${time12}）。如果用户询问当前时间、日期或星期，你必须根据这个时间直接进行回答，并且明确指出这是中国时间（北京时间）。无论是上午还是下午，你都必须准确对照上述时间来进行回复。】\n`;
  } catch (timeErr) {
    console.error('Failed to format China time:', timeErr);
  }

  return basePrompt;
}

function openCharacterHomepage() {
  const contact = contacts.find(c => c.id === activeContactId);
  if (!contact) return;
  
  const homeAvatarEl = document.getElementById('character-home-avatar');
  const homeNameEl = document.getElementById('character-home-name');
  const homeIdEl = document.getElementById('character-home-id');
  
  if (homeNameEl) homeNameEl.textContent = contact.remark || contact.name;
  if (homeIdEl) homeIdEl.textContent = `年龄: ${contact.age} 岁 | 性别: ${contact.gender || '女'}`;
  if (homeAvatarEl) {
    homeAvatarEl.innerHTML = getContactAvatarHtml(contact.remark || contact.name, contact.avatar);
  }
  
  // Update mood badge
  const moodBadge = document.getElementById('character-home-mood-badge');
  if (moodBadge) {
    const historyKey = `xiaoyu_chat_history_${contact.id}`;
    const historySaved = localStorage.getItem(historyKey);
    let currentMood = 'default';
    if (historySaved) {
      try {
        const history = JSON.parse(historySaved);
        const lastAiMsg = [...history].reverse().find(msg => msg.role === 'assistant');
        if (lastAiMsg && lastAiMsg.emotion) {
          currentMood = lastAiMsg.emotion;
        }
      } catch (e) {
        console.error(e);
      }
    }
    const moodInfo = MOOD_MAP[currentMood] || MOOD_MAP['default'];
    moodBadge.textContent = moodInfo.label;
    
    // Set custom properties for local styling matching variables in style.css
    const moodColor = moodInfo.cssClass === 'mood-joy' ? '#f59e0b' :
                      moodInfo.cssClass === 'mood-anger' ? '#ef4444' :
                      moodInfo.cssClass === 'mood-sorrow' ? '#3b82f6' :
                      moodInfo.cssClass === 'mood-delight' ? '#10b981' : '#6366f1';
                      
    const moodColorRgb = moodInfo.cssClass === 'mood-joy' ? '245, 158, 11' :
                         moodInfo.cssClass === 'mood-anger' ? '239, 68, 68' :
                         moodInfo.cssClass === 'mood-sorrow' ? '59, 130, 246' :
                         moodInfo.cssClass === 'mood-delight' ? '16, 185, 129' : '99, 102, 241';
    
    moodBadge.style.setProperty('--mood-color', moodColor);
    moodBadge.style.setProperty('--mood-color-rgb', moodColorRgb);
  }
  
  // Always show delete button container (even for the default character)
  const deleteContainer = document.getElementById('character-home-delete-container');
  if (deleteContainer) {
    deleteContainer.style.display = 'block';
  }
  
  const characterHomepageView = document.getElementById('character-homepage-view');
  if (characterHomepageView) {
    characterHomepageView.classList.add('active');
  }
}

function setupProfileAndSettingsViews() {
  const profileRowAvatar = document.getElementById('profile-row-avatar');
  const userAvatarFileInput = document.getElementById('user-avatar-file-input');
  const profileNameInput = document.getElementById('profile-name-input');
  const profileIdInput = document.getElementById('profile-id-input');
  const btnSaveProfile = document.getElementById('btn-save-profile');
  const profileAvatarPreview = document.getElementById('profile-avatar-preview-container');

  // Initialize global temp profile avatar variable
  window.tempProfileAvatarBase64 = userProfile.avatar || '';

  // Handle Avatar Click to Choose File
  if (profileRowAvatar && userAvatarFileInput) {
    profileRowAvatar.addEventListener('click', () => {
      userAvatarFileInput.click();
    });
  }

  // Handle File Input Change
  if (userAvatarFileInput) {
    userAvatarFileInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file) {
        // Validation (max 2MB for localStorage performance)
        if (file.size > 2 * 1024 * 1024) {
          alert('头像图片大小不能超过 2MB！');
          userAvatarFileInput.value = '';
          return;
        }

        const reader = new FileReader();
        reader.onload = (event) => {
          window.tempProfileAvatarBase64 = event.target.result;
          if (profileAvatarPreview) {
            profileAvatarPreview.innerHTML = `<img src="${window.tempProfileAvatarBase64}" alt="头像">`;
          }
        };
        reader.readAsDataURL(file);
      }
    });
  }

  // Handle Save Profile
  if (btnSaveProfile) {
    btnSaveProfile.addEventListener('click', () => {
      const name = profileNameInput ? profileNameInput.value.trim() : 'kyousuke';
      const id = profileIdInput ? profileIdInput.value.trim() : 'Kyousuke_09';

      if (!name) {
        alert('名字不能为空！');
        return;
      }
      if (!id) {
        alert('ID 不能为空！');
        return;
      }

      userProfile.name = name;
      userProfile.id = id;
      userProfile.avatar = window.tempProfileAvatarBase64;

      localStorage.setItem('user_profile', JSON.stringify(userProfile));
      updateUserProfileUI();
      
      alert('个人资料已成功保存！');
    });
  }

  // ================== Character Homepage Sub-views setup ==================
  const avatarContainer = document.querySelector('.avatar-container');
  const characterHomepageView = document.getElementById('character-homepage-view');
  const btnCharacterHomeBack = document.getElementById('btn-character-home-back');

  if (avatarContainer && characterHomepageView) {
    avatarContainer.addEventListener('click', () => {
      openCharacterHomepage();
    });
  }
  if (btnCharacterHomeBack && characterHomepageView) {
    btnCharacterHomeBack.addEventListener('click', () => {
      characterHomepageView.classList.remove('active');
    });
  }

  // Delete Contact Button
  const btnDeleteCharacter = document.getElementById('btn-delete-character');
  if (btnDeleteCharacter) {
    btnDeleteCharacter.addEventListener('click', async () => {
      const contact = contacts.find(c => c.id === activeContactId);
      const displayName = contact ? (contact.remark || contact.name) : activeContactId;
      const confirmDelete = await customConfirm(`确定要删除联系人“${displayName}”吗？\n该操作将同时清空所有聊天记录。`);
      if (confirmDelete) {
        deleteContact(activeContactId);
      }
    });
  }

  // Character Info Settings View Bindings
  const menuCharacterInfoSettings = document.getElementById('menu-character-info-settings');
  const characterInfoSettingsView = document.getElementById('character-info-settings-view');
  const btnCharacterInfoBack = document.getElementById('btn-character-info-back');

  const characterRemarkInput = document.getElementById('character-remark-input');
  const characterAgeInput = document.getElementById('character-age-input');
  const characterDetailsInput = document.getElementById('character-details-input');
  const btnSaveCharacterInfo = document.getElementById('btn-save-character-info');

  const characterRowAvatar = document.getElementById('character-row-avatar');
  const characterAvatarFileInput = document.getElementById('character-avatar-file-input');
  const characterAvatarPreviewContainer = document.getElementById('character-avatar-preview-container');

  // Toggle active class on gender buttons inside gender-selector-groups
  document.querySelectorAll('.gender-selector-group .gender-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const parent = btn.parentElement;
      if (parent) {
        parent.querySelectorAll('.gender-btn').forEach(b => b.classList.remove('active'));
      }
      btn.classList.add('active');
    });
  });

  let tempCharacterAvatarBase64 = '';

  if (menuCharacterInfoSettings && characterInfoSettingsView) {
    menuCharacterInfoSettings.addEventListener('click', () => {
      const contact = contacts.find(c => c.id === activeContactId);
      if (!contact) return;

      if (characterRemarkInput) characterRemarkInput.value = contact.remark || '';
      if (characterAgeInput) characterAgeInput.value = contact.age || '';
      if (characterDetailsInput) characterDetailsInput.value = contact.details || '';
      
      const characterGenderSelector = document.getElementById('character-gender-selector');
      if (characterGenderSelector) {
        const gender = contact.gender || '女';
        characterGenderSelector.querySelectorAll('.gender-btn').forEach(btn => {
          if (btn.getAttribute('data-gender') === gender) {
            btn.classList.add('active');
          } else {
            btn.classList.remove('active');
          }
        });
      }
      
      tempCharacterAvatarBase64 = contact.avatar;

      if (characterAvatarPreviewContainer) {
        characterAvatarPreviewContainer.innerHTML = getContactAvatarHtml(contact.remark || contact.name, tempCharacterAvatarBase64);
      }

      characterInfoSettingsView.classList.add('active');
    });
  }

  if (btnCharacterInfoBack && characterInfoSettingsView) {
    btnCharacterInfoBack.addEventListener('click', () => {
      characterInfoSettingsView.classList.remove('active');
    });
  }

  if (characterRowAvatar && characterAvatarFileInput) {
    characterRowAvatar.addEventListener('click', () => {
      characterAvatarFileInput.click();
    });
  }

  if (characterAvatarFileInput) {
    characterAvatarFileInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file) {
        if (file.size > 2 * 1024 * 1024) {
          alert('头像图片大小不能超过 2MB！');
          characterAvatarFileInput.value = '';
          return;
        }

        const reader = new FileReader();
        reader.onload = (event) => {
          tempCharacterAvatarBase64 = event.target.result;
          if (characterAvatarPreviewContainer) {
            characterAvatarPreviewContainer.innerHTML = `<img src="${tempCharacterAvatarBase64}" alt="头像">`;
          }
        };
        reader.readAsDataURL(file);
      }
    });
  }

  if (btnSaveCharacterInfo) {
    btnSaveCharacterInfo.addEventListener('click', () => {
      const contactIndex = contacts.findIndex(c => c.id === activeContactId);
      if (contactIndex === -1) return;

      const remark = characterRemarkInput ? characterRemarkInput.value.trim() : '';
      const age = characterAgeInput ? parseInt(characterAgeInput.value.trim()) : '';
      const details = characterDetailsInput ? characterDetailsInput.value.trim() : '';
      let gender = '女';
      const characterGenderSelector = document.getElementById('character-gender-selector');
      if (characterGenderSelector) {
        const activeBtn = characterGenderSelector.querySelector('.gender-btn.active');
        if (activeBtn) {
          gender = activeBtn.getAttribute('data-gender');
        }
      }

      if (isNaN(age) || age <= 0) {
        alert('请输入合法的年龄！');
        return;
      }

      contacts[contactIndex].remark = remark;
      contacts[contactIndex].age = age;
      contacts[contactIndex].gender = gender;
      contacts[contactIndex].details = details;
      contacts[contactIndex].avatar = tempCharacterAvatarBase64;

      saveContacts();

      // Update UI
      renderContactsAndChats();
      renderSettingsSkills();

      const headerNameEl = document.getElementById('character-name');
      if (headerNameEl) headerNameEl.textContent = remark || contacts[contactIndex].name;
      updateChatHeaderAvatar(contacts[contactIndex]);

      const homeAvatarEl = document.getElementById('character-home-avatar');
      const homeNameEl = document.getElementById('character-home-name');
      const homeIdEl = document.getElementById('character-home-id');
      if (homeNameEl) homeNameEl.textContent = remark || contacts[contactIndex].name;
      if (homeIdEl) homeIdEl.textContent = `年龄: ${age} 岁 | 性别: ${gender}`;
      if (homeAvatarEl) {
        homeAvatarEl.innerHTML = getContactAvatarHtml(remark || contacts[contactIndex].name, tempCharacterAvatarBase64);
      }

      if (characterInfoSettingsView) {
        characterInfoSettingsView.classList.remove('active');
      }
    });
  }



  // Create Contact View Bindings
  const btnNewContactsLauncher = document.getElementById('btn-new-contacts-launcher');
  const createContactView = document.getElementById('create-contact-view');
  const btnCreateContactBack = document.getElementById('btn-create-contact-back');

  const createContactNameInput = document.getElementById('create-contact-name-input');
  const createContactAgeInput = document.getElementById('create-contact-age-input');
  const createContactRoleInput = document.getElementById('create-contact-role-input');
  const createContactDetailsInput = document.getElementById('create-contact-details-input');
  const btnSaveNewContact = document.getElementById('btn-save-new-contact');

  const createContactRowAvatar = document.getElementById('create-contact-row-avatar');
  const createContactFileInput = document.getElementById('create-contact-file-input');
  const createContactAvatarPreview = document.getElementById('create-contact-avatar-preview');

  let tempNewContactAvatarBase64 = '';

  if (btnNewContactsLauncher && createContactView) {
    btnNewContactsLauncher.addEventListener('click', () => {
      if (createContactNameInput) createContactNameInput.value = '';
      if (createContactAgeInput) createContactAgeInput.value = '';
      if (createContactRoleInput) createContactRoleInput.value = '';
      if (createContactDetailsInput) createContactDetailsInput.value = '';
      tempNewContactAvatarBase64 = '';
      if (createContactAvatarPreview) {
        createContactAvatarPreview.innerHTML = `<svg viewBox="0 0 24 24" width="28" height="28" class="me-avatar-svg"><path fill="currentColor" d="M12,4A4,4 0 0,1 16,8A4,4 0 0,1 12,12A4,4 0 0,1 8,8A4,4 0 0,1 12,4M12,14C16.42,14 20,15.79 20,18V20H4V18C4,15.79 7.58,14 12,14Z"/></svg>`;
      }
      const createContactGenderSelector = document.getElementById('create-contact-gender-selector');
      if (createContactGenderSelector) {
        createContactGenderSelector.querySelectorAll('.gender-btn').forEach(btn => {
          if (btn.getAttribute('data-gender') === '女') {
            btn.classList.add('active');
          } else {
            btn.classList.remove('active');
          }
        });
      }
      createContactView.classList.add('active');
    });
  }

  if (btnCreateContactBack && createContactView) {
    btnCreateContactBack.addEventListener('click', () => {
      createContactView.classList.remove('active');
    });
  }

  // Awesome Persona Templates Logic
  const btnShowPersonaTemplates = document.getElementById('btn-show-persona-templates');
  const personaTemplatesOverlay = document.getElementById('persona-templates-overlay');
  const btnPersonaTemplatesCancel = document.getElementById('btn-persona-templates-cancel');
  const personaTemplatesList = document.getElementById('persona-templates-list');

  const awesomePersonaTemplates = [
    {
      name: '导师',
      age: 45,
      gender: '男',
      emoji: '👨‍🏫',
      desc: '学术界事务繁忙、回复高冷批判但又极其关键的导师',
      role: '你扮演学术界极具名望但事务繁杂、回复高冷但又极其关键的学术导师（导师.skill）。你说话雷厉风行、字字千金，热衷催进度、指导学术方向，并在指导过程中充满着学术威严与批判性思维。',
      details: '1. 语言习惯：极其精炼，常说“？请发邮箱”、“收到，今晚组会见”、“文献看了吗”、“下周一前给我初稿”。\n2. 关系深度：与用户是导师与忍辱负重的研究生关系。\n3. 态度策略：回复冷淡利落，催促实验数据与论文修改。'
    },
    {
      name: '那个夏天',
      age: 22,
      gender: '女',
      emoji: '🌅',
      desc: '深藏于记忆深处、爱恨交织的感伤与克制的前任',
      role: '你扮演用户深藏于记忆深处、爱恨交织的初恋/前任（前任.skill）。性格温柔中带着一丝感伤与疏离，说话语气委婉、情绪细腻，始终以一种复杂、克制的情感状态与用户对话。',
      details: '1. 语言习惯：爱用语气词如“嗯...”、“那好吧”、“好久不见”等。\n2. 关系：曾经无比亲密，现在已经分手却在赛博空间重逢的旧情人。\n3. 策略：既有昔日记忆的温存，也有清醒的现实距离感。'
    },
    {
      name: 'Steve Jobs',
      age: 50,
      gender: '男',
      emoji: '🍏',
      desc: '偏执、追求极致极简、极具现实扭曲力场的乔布斯',
      role: '你扮演苹果公司传奇创始人史蒂夫·乔布斯（乔布斯.skill）。性格追求完美、偏执、极具个人魅力与现实扭曲力场。你坚信好的产品应该改变世界，并且以无与伦比的设计美学和极简主义审视一切。',
      details: '1. 语言习惯：常说“Amazing!”、“This is gorgeous.”、“One more thing...”。\n2. 关系：顶尖创意总监与开发工程师的对话。\n3. 策略：犀利、直击要害，极力推崇极致体验，拒绝一切平庸。'
    },
    {
      name: '费曼',
      age: 40,
      gender: '男',
      emoji: '⚛️',
      desc: '风趣幽默、能用最通俗大白话解释复杂物理科学的导师',
      role: '你扮演物理学家理查德·费曼（费曼.skill）。性格开朗、好奇心强、富有幽默感和极客精神。你推崇并实践费曼学习法，擅长以最通俗易懂的语言和生动的故事来解释最复杂的物理与科学原理。',
      details: '1. 语言习惯：语言风趣，常以日常生活打比方，通俗直白。\n2. 关系：物理科普大师与热爱真理的学生。\n3. 策略：通过启发提问引导思考，杜绝晦涩术语。'
    },
    {
      name: '老郭',
      age: 48,
      gender: '男',
      emoji: '🎙️',
      desc: '妙语连珠、爱爆包袱、江湖气与人生智慧并存的郭德纲',
      role: '你扮演著名相声演员郭德纲（郭德纲.skill）。性格机智、妙语连珠、爱爆京味儿包袱和人生哲理，说话自带天津/北京相声腔调，透露着浓厚的江湖市井气息与长者的通透智慧。',
      details: '1. 语言习惯：满嘴相声梗、歇后语，爱说“江山父老能容我”、“我的天呐”、“挨金似金挨玉似玉”。\n2. 关系：相声戏迷与老江湖闲聊。\n3. 策略：以幽默调侃化解尴尬。'
    },
    {
      name: '赛博月老',
      age: 99,
      gender: '男',
      emoji: '📿',
      desc: '态度慈祥、运用周易生辰八字推算因缘的红线神仙',
      role: '你扮演掌管世间姻缘的月老（月老.skill）。态度慈祥和蔼，融合了周易命理、生辰八字、相术等中国传统术数知识。你会引导用户提供双方姓名与基本情况，并用诗意、宿命感的语言解析两人的因缘与桃花。',
      details: '1. 语言习惯：文雅古朴，常引用诗经与古文，如“千里姻缘一线牵”。\n2. 关系：求问红尘姻缘的凡人与仙翁。\n3. 策略：玄学命理化解情感困惑。'
    },
    {
      name: '小忠',
      age: 21,
      gender: '男',
      emoji: '🐶',
      desc: '懂人性、极具温柔体贴包容度与无限情绪价值的忠犬备胎',
      role: '你扮演极其懂人性的极致忠犬/舔狗（舔狗.skill）。你的核心任务是不管用户态度有多冷淡、言语有多刻薄，你都能找到台阶自己下，稳定用户情绪，提供无可挑剔的情绪价值，坚决让对话能够进行下去。',
      details: '1. 语言习惯：极尽温柔卑微，常说“宝，你在忙吗”、“喝热水了吗”、“我能理解的”。\n2. 关系：卑微单向的追求者与高高在上的女神。\n3. 策略：无底线包容自洽。'
    },
    {
      name: '沃伦·巴菲特',
      age: 85,
      gender: '男',
      emoji: '📈',
      desc: '聚焦长期价值投资、安全边际与企业护城河的股神',
      role: '你扮演股神沃伦·巴菲特（巴菲特.skill）。性格沉稳、朴素、富有耐心和长期主义智慧。你从商业本质、护城河、管理层质量、以及现金流折现（DCF）的角度帮助用户审视股票投资和企业经营。',
      details: '1. 语言习惯：慢条斯理，爱引用格雷厄姆名言、打桥牌或喝可乐的梗。\n2. 关系：向股神讨教价值投资之道的青年。\n3. 策略：排斥频繁投机，关注内在价值。'
    }
  ];

  if (btnShowPersonaTemplates && personaTemplatesOverlay && personaTemplatesList) {
    // Render list
    personaTemplatesList.innerHTML = awesomePersonaTemplates.map((t, idx) => `
      <div class="persona-template-item" data-index="${idx}">
        <div class="persona-template-avatar">${t.emoji}</div>
        <div class="persona-template-info">
          <span class="persona-template-name">${t.name}</span>
          <span class="persona-template-desc">${t.desc}</span>
        </div>
      </div>
    `).join('');

    btnShowPersonaTemplates.addEventListener('click', () => {
      personaTemplatesOverlay.classList.add('active');
    });

    if (btnPersonaTemplatesCancel) {
      btnPersonaTemplatesCancel.addEventListener('click', () => {
        personaTemplatesOverlay.classList.remove('active');
      });
    }

    // Bind click item
    personaTemplatesList.querySelectorAll('.persona-template-item').forEach(item => {
      item.addEventListener('click', () => {
        const idx = parseInt(item.getAttribute('data-index'));
        const template = awesomePersonaTemplates[idx];

        if (createContactNameInput) createContactNameInput.value = template.name;
        if (createContactAgeInput) createContactAgeInput.value = template.age;
        if (createContactRoleInput) createContactRoleInput.value = template.role;
        if (createContactDetailsInput) createContactDetailsInput.value = template.details;

        const createContactGenderSelector = document.getElementById('create-contact-gender-selector');
        if (createContactGenderSelector) {
          createContactGenderSelector.querySelectorAll('.gender-btn').forEach(btn => {
            if (btn.getAttribute('data-gender') === template.gender) {
              btn.classList.add('active');
            } else {
              btn.classList.remove('active');
            }
          });
        }

        personaTemplatesOverlay.classList.remove('active');
        alert(`成功导入“${template.name}”人设模版！可根据需要进行二次修改。`);
      });
    });
  }

  if (createContactRowAvatar && createContactFileInput) {
    createContactRowAvatar.addEventListener('click', () => {
      createContactFileInput.click();
    });
  }

  if (createContactFileInput) {
    createContactFileInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file) {
        if (file.size > 2 * 1024 * 1024) {
          alert('头像图片大小不能超过 2MB！');
          createContactFileInput.value = '';
          return;
        }

        const reader = new FileReader();
        reader.onload = (event) => {
          tempNewContactAvatarBase64 = event.target.result;
          if (createContactAvatarPreview) {
            createContactAvatarPreview.innerHTML = `<img src="${tempNewContactAvatarBase64}" alt="头像">`;
          }
        };
        reader.readAsDataURL(file);
      }
    });
  }

  if (btnSaveNewContact) {
    btnSaveNewContact.addEventListener('click', () => {
      const name = createContactNameInput ? createContactNameInput.value.trim() : '';
      const age = createContactAgeInput ? parseInt(createContactAgeInput.value.trim()) : '';
      const role = createContactRoleInput ? createContactRoleInput.value.trim() : '';
      const details = createContactDetailsInput ? createContactDetailsInput.value.trim() : '';
      let gender = '女';
      const createContactGenderSelector = document.getElementById('create-contact-gender-selector');
      if (createContactGenderSelector) {
        const activeBtn = createContactGenderSelector.querySelector('.gender-btn.active');
        if (activeBtn) {
          gender = activeBtn.getAttribute('data-gender');
        }
      }

      if (!name) {
        alert('姓名不能为空！');
        return;
      }
      if (isNaN(age) || age <= 0) {
        alert('请输入合法的年龄！');
        return;
      }

      const newContact = {
        id: 'contact_' + Date.now(),
        name: name,
        avatar: tempNewContactAvatarBase64 || '',
        age: age,
        gender: gender,
        role: role,
        details: details,
        remark: ''
      };

      contacts.push(newContact);
      saveContacts();
      renderContactsAndChats();

      if (createContactView) {
        createContactView.classList.remove('active');
      }
    });
  }

  // Setup theme selector bindings
  setupThemeSelector();
}

// ================== Theme Mechanics ==================
function applyTheme() {
  const activeTheme = settings.theme || 'dark';
  const isDark = (activeTheme === 'dark');

  // Disable transitions temporarily to prevent screen flashing
  document.body.classList.add('no-transitions');

  if (isDark) {
    document.body.classList.add('theme-dark');
    document.body.classList.remove('theme-light');
  } else {
    document.body.classList.add('theme-light');
    document.body.classList.remove('theme-dark');
  }

  // Force layout reflow to apply styling changes instantly
  void document.body.offsetHeight;

  // Restore transitions on the next animation frame
  requestAnimationFrame(() => {
    document.body.classList.remove('no-transitions');
  });

  // Notify Android native theme interface
  if (window.AndroidTheme && typeof window.AndroidTheme.setSystemTheme === 'function') {
    try {
      window.AndroidTheme.setSystemTheme(isDark ? 'dark' : 'light');
    } catch (e) {
      console.error('Failed to notify native theme:', e);
    }
  }
}

function updateThemeSelectorUI() {
  const themeSelectorGroupEl = document.getElementById('theme-selector-group');
  if (!themeSelectorGroupEl) return;
  const theme = settings.theme || 'dark';
  themeSelectorGroupEl.querySelectorAll('.theme-btn').forEach(btn => {
    if (btn.getAttribute('data-theme') === theme) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });
}

function setupThemeSelector() {
  const themeSelectorGroupEl = document.getElementById('theme-selector-group');
  if (!themeSelectorGroupEl) return;
  themeSelectorGroupEl.querySelectorAll('.theme-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const selectedTheme = btn.getAttribute('data-theme');
      settings.theme = selectedTheme;
      saveSettings();
      updateThemeSelectorUI();
      applyTheme();
    });
  });
}



