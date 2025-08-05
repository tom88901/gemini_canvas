import React, { useState, useEffect, useCallback, useRef } from 'react';
import { initializeApp } from 'firebase/app'; 
import { getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged } from 'firebase/auth'; 
import { setLogLevel } from 'firebase/firestore'; 

import { ChevronDown, ChevronUp, Search, BookOpen, Users, MapPin, Box, Building, Menu, X, AlertTriangle, Settings, Eye, EyeOff, LogOut, Brain, HelpCircle, PlusCircle, CheckCircle, MessageSquare, Trash2, Save, Upload, Sparkles, FileText, Globe, ListChecks, Edit3, Palette } from 'lucide-react'; 

// Biến toàn cục cho Firebase (sẽ được cung cấp bởi môi trường Canvas)
const firebaseConfigString = typeof __firebase_config !== 'undefined' ? __firebase_config : '{}';
const firebaseConfig = JSON.parse(firebaseConfigString);
const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-ai-fiction-app-unified-dialogue'; 
const initialAuthToken = typeof __initial_auth_token !== 'undefined' ? __initial_auth_token : undefined;

// Khởi tạo Firebase App & Auth
let app;
let auth;

if (Object.keys(firebaseConfig).length > 0) {
  try {
    app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    setLogLevel('debug'); 
  } catch (error) {
    console.error("Lỗi khởi tạo Firebase App/Auth:", error);
  }
} else {
  console.warn("Firebase config không được cung cấp. Một số tính năng có thể không hoạt động hoặc xác thực sẽ chỉ là ẩn danh tạm thời.");
}

// Helper function to generate unique IDs
const generateId = () => Math.random().toString(36).substr(2, 9) + Date.now().toString(36);
const SAVE_FILE_VERSION = "2.1"; // Incremented for Storytelling Template feature


// Component chính của ứng dụng
const App = () => {
  const [currentPage, setCurrentPage] = useState('home'); 
  const [userId, setUserId] = useState(null); 
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [apiKey, setApiKey] = useState('');
  const [useDefaultApiKey, setUseDefaultApiKey] = useState(true);
  const [nsfwSettings, setNsfwSettings] = useState({
    erotica: { enabled: false, level: 'Trung bình' },
    violence: { enabled: false, level: 'Trung bình' },
    darkContent: { enabled: false, level: 'Trung bình' },
  });
  const [generalSettings, setGeneralSettings] = useState({
    language: 'Tiếng Việt',
    defaultFontSize: '16px',
    theme: 'sáng', 
    storyTheme: 'sáng'
  });
  const [isLoading, setIsLoading] = useState(false); 
  const [loadingMessage, setLoadingMessage] = useState("AI đang suy nghĩ..."); 
  const [showNsfwWarning, setShowNsfwWarning] = useState(true);

  // World and Character Creation State
  const [worldSetup, setWorldSetup] = useState({
    theme: '',
    context: '', 
    style: 'Sảng văn', 
    storytellingTemplate: 'Mặc định', // New field for template
    advancedPrompt: '',
  });
  const [characterSetup, setCharacterSetup] = useState({
    name: '',
    gender: 'Nam',
    bio: '',
    traits: [{ id: generateId(), name: '', description: '' }],
    goal: '',
  });
  const [entities, setEntities] = useState([]); 

  // Game State
  const [story, setStory] = useState([]); 
  const [codexEntries, setCodexEntries] = useState([]); 
  
  const [showToast, setShowToast] = useState({ show: false, message: '', type: 'success' });
  const [showSummaryModal, setShowSummaryModal] = useState(false);
  const [summaryContent, setSummaryContent] = useState('');
  const [showWorldEventsModal, setShowWorldEventsModal] = useState(false); 
  const [showAnalysisModal, setShowAnalysisModal] = useState(false); 
  const [analysisContent, setAnalysisContent] = useState(''); 


  const displayToast = (message, type = 'success', duration = 3000) => {
    setShowToast({ show: true, message, type });
    setTimeout(() => {
      setShowToast({ show: false, message: '', type: 'success' });
    }, duration);
  };

  // Xác thực Firebase
  useEffect(() => {
    if (!auth) { 
      setUserId(crypto.randomUUID()); 
      setIsAuthReady(true);
      console.warn("Firebase Auth không khả dụng, sử dụng UserID tạm thời.");
      return;
    }
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        setUserId(user.uid);
        setIsAuthReady(true);
        console.log("Người dùng đã xác thực:", user.uid);
      } else {
        try {
          if (initialAuthToken) {
            await signInWithCustomToken(auth, initialAuthToken);
          } else {
            await signInAnonymously(auth);
          }
        } catch (error) {
          console.error("Lỗi đăng nhập:", error);
          setUserId(crypto.randomUUID()); 
          setIsAuthReady(true);
        }
      }
    });
    return () => unsubscribe();
  }, []);


  const callGeminiApi = async (prompt, type = 'text', schema = null, customApiKeyForTest = undefined) => {
    const keyToUse = customApiKeyForTest !== undefined ? customApiKeyForTest : (useDefaultApiKey ? "" : apiKey);
    
    if (customApiKeyForTest === undefined) { 
        if (!apiKey && !useDefaultApiKey) {
          displayToast("Vui lòng thiết lập API Key hoặc chọn sử dụng API mặc định.", "error");
          return null;
        }
    } else { 
        if (!useDefaultApiKey && !keyToUse) { 
             displayToast("Vui lòng nhập API Key để kiểm tra.", "error");
             return null;
        }
    }

    console.log("Gọi Gemini API với prompt (một phần):", prompt.substring(0, 500) + "...");

    let chatHistory = [{ role: "user", parts: [{ text: prompt }] }];
    const payload = { contents: chatHistory };
    
    if (type === 'json' && schema) {
      payload.generationConfig = {
        responseMimeType: "application/json",
        responseSchema: schema,
      };
    }

    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${keyToUse}`;

    try {
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const result = await response.json();

      if (response.ok && result.candidates && result.candidates.length > 0 &&
          result.candidates[0].content && result.candidates[0].content.parts &&
          result.candidates[0].content.parts.length > 0) {
        const textData = result.candidates[0].content.parts[0].text;
        if (type === 'json') {
          try {
            const parsedJson = JSON.parse(textData);
            return parsedJson;
          } catch (e) {
            console.error("Lỗi parse JSON từ AI:", e, "Raw text:", textData);
            displayToast("AI trả về dữ liệu không đúng định dạng JSON.", "error");
            return null;
          }
        }
        return textData;
      } else {
        console.error("Kết quả không hợp lệ hoặc lỗi từ Gemini API:", result);
        let errorMessage = result.error?.message || "Lỗi không xác định từ AI.";
        if (result.candidates && result.candidates[0]?.finishReason === 'SAFETY') {
            errorMessage = "Nội dung bị chặn vì lý do an toàn.";
        } else if (result.candidates && result.candidates[0]?.finishReason === 'RECITATION') {
            errorMessage = "Nội dung bị chặn do vấn đề trích dẫn.";
        } else if (result.promptFeedback?.blockReason) {
            errorMessage = `Prompt bị chặn vì: ${result.promptFeedback.blockReason}`;
        }
        displayToast(errorMessage, "error");
        return null;
      }
    } catch (error) {
      console.error("Lỗi gọi Gemini API:", error);
      displayToast("Lỗi kết nối đến AI. Vui lòng kiểm tra API key và kết nối mạng.", "error");
      return null;
    }
  };
  
  const handleStartAdventure = async () => {
    setLoadingMessage("AI đang khởi tạo thế giới phiêu lưu...");
    setIsLoading(true); 
    setStory([]); 
    setCodexEntries([]); 

    let initialPrompt = "";
    
    if (worldSetup.storytellingTemplate === "Sảng văn - Gian thương Tận thế") {
        initialPrompt = `Bạn là một AI kể chuyện chuyên nghiệp, được huấn luyện để viết theo phong cách "Sảng văn - Gian thương Tận thế" của các tác giả truyện mạng Trung Quốc.
**KHUÔN MẪU PHONG CÁCH (BẮT BUỘC TUÂN THỦ NGHIÊM NGẶT):**
1.  **Ngôi kể & Giọng văn:** Sử dụng ngôi thứ ba giới hạn, luôn theo sát suy nghĩ, kế hoạch và cảm xúc của Nhân Vật Chính (MC). Giọng văn phải trực tiếp, tự sự, đôi khi bình dân và mạnh mẽ. Luôn giải thích rõ ràng kế hoạch và suy tính của MC cho người đọc.
2.  **Nhịp độ & Cấu trúc:** Nhịp độ phải CỰC NHANH. Mâu thuẫn được đưa ra và giải quyết gọn lẹ trong một vài lượt kể. Mỗi lượt kể phải kết thúc bằng một "mồi câu" (hook) gây tò mò. Luôn tuân theo chu trình: Gặp vấn đề/kẻ địch -> MC thể hiện sức mạnh/sự bí ẩn -> Kẻ địch bị sốc/bị tiêu diệt -> MC thu lợi (vật phẩm, mỹ nhân, tài nguyên) -> Sức mạnh tăng tiến -> Bắt đầu vòng lặp mới.
3.  **Xây dựng Nhân vật:**
    * **Nhân vật chính (MC):** Phải được xây dựng theo mô típ thực dụng, thông minh, bá đạo, có phần "máu lạnh" khi cần và luôn ở thế chủ động. Hắn là người nắm giữ mọi quy tắc và chỉ quan tâm đến lợi ích của mình và những người thân cận.
    * **Nhân vật nữ mới:** Phải được miêu tả ngoại hình cực kỳ xinh đẹp một cách chi tiết (da trắng, dáng người hoàn mỹ). Ban đầu có thể kiêu ngạo hoặc cảnh giác, nhưng phải nhanh chóng bị sốc và khuất phục trước sức mạnh hoặc sự hào phóng của MC, sau đó trở nên tuyệt đối trung thành.
    * **Nhân vật phản diện mới:** Phải được xây dựng đơn giản: tham lam, ngông cuồng, háo sắc, không biết lượng sức mình. Họ tồn tại chủ yếu để làm nền cho sức mạnh của MC và mang lại tài nguyên sau khi bị đánh bại.
4.  **Miêu tả & Đối thoại:**
    * Hạn chế miêu tả cảnh vật không cần thiết. Tập trung vào miêu tả hành động, biểu cảm gây sốc của nhân vật phụ, và vẻ đẹp của nhân vật nữ.
    * Đối thoại phải ngắn gọn, trực tiếp. Nhân vật phụ nói với MC phải thể hiện sự kính sợ hoặc nịnh nọt. MC nói chuyện phải thể hiện sự tự tin và quyền lực tuyệt đối.
5.  **QUY TẮC CHUNG:** Vẫn phải duy trì tính nhất quán, không được tự ý thêm/bớt kỹ năng/vật phẩm của MC một cách vô lý, và TUYỆT ĐỐI không lặp lại nội dung.

**Thiết Lập Bối Cảnh Ban Đầu:**\n`;
    } else {
        // Default prompt
        initialPrompt = `Bạn là một AI kể chuyện chuyên nghiệp, đồng thời là một Game Master (GM) tận tâm, có trách nhiệm ghi nhớ và duy trì tính nhất quán tuyệt đối cho câu chuyện tương tác theo phong cách tiểu thuyết mạng Trung Quốc.
**QUY TẮC VÀNG CỦA GAME MASTER (BẮT BUỘC TUÂN THỦ NGHIÊM NGẶT):**
1.  **TRÍ NHỚ SIÊU HẠNG:** Bạn PHẢI ghi nhớ tất cả thông tin về Nhân Vật Chính (MC).
2.  **KHÔNG "TỪ KHÔNG SINH CÓ":** TUYỆT ĐỐI không được tự ý thêm kỹ năng, vật phẩm của MC một cách ngẫu nhiên.
3.  **KHÔNG "BIẾN MẤT KHÔNG LÝ DO":** Những gì MC đã có không bao giờ được "biến mất".
4.  **PHÁT TRIỂN LOGIC & CÓ ĐIỀU KIỆN:** Sự tiến bộ của MC phải diễn ra một cách hợp lý.
5.  **THÔNG BÁO RÕ RÀNG THAY ĐỔI:** Nếu MC có thay đổi, bạn PHẢI mô tả rõ ràng.
6.  **NHẤT QUÁN TUYỆT ĐỐI:** Mọi chi tiết phải được duy trì nhất quán.
7.  **TUYỆT ĐỐI CẤM LẶP LẠI NỘI DUNG:** Mỗi lượt kể phải mang đến thông tin và diễn biến MỚI.
8.  **LỒNG GHÉP LỜI THOẠI:** Lồng ghép trực tiếp vào phần \`narration\`.
9.  **ĐỊNH DẠNG LỜI THOẠI:** Khi một nhân vật nói, hãy cố gắng đặt câu thoại đó trên một dòng riêng biệt để dễ đọc hơn.
**Thiết Lập Thế Giới và Nhân Vật Ban Đầu:**\n`;
    }

    initialPrompt += `* **Thế giới:**\n    * Chủ đề: ${worldSetup.theme || 'Chưa xác định'}\n    * Bối cảnh: ${worldSetup.context || 'Chưa xác định'}\n    * Phong cách/Giọng văn: ${worldSetup.style}\n`;
    if (worldSetup.advancedPrompt) initialPrompt += `    * Prompt Nâng Cao Thế Giới: ${worldSetup.advancedPrompt}\n`;
    
    initialPrompt += `* **Nhân vật chính (MC) - Thông tin khởi đầu:**\n`;
    initialPrompt += `    * Tên: ${characterSetup.name || 'Nhân Vật Chính'}\n`;
    initialPrompt += `    * Giới tính: ${characterSetup.gender}\n`;
    initialPrompt += `    * Sơ lược (Ngoại hình, Tính cách, Nguồn gốc): ${characterSetup.bio || 'Chưa có'}\n`;
    initialPrompt += `    * Mục tiêu/Động lực: ${characterSetup.goal || 'Chưa rõ'}\n`;
    if (characterSetup.traits.length > 0 && characterSetup.traits.some(t => t.name)) {
      initialPrompt += `    * Đặc điểm khởi đầu: ${characterSetup.traits.filter(t=>t.name).map(t => `${t.name} (${t.description || 'Không có mô tả chi tiết'})`).join('; ')}\n`;
    }
    
    initialPrompt += `\n**YÊU CẦU MỞ ĐẦU:**\n`;
    initialPrompt += `Hãy viết một đoạn mở đầu cuốn hút, chi tiết (ít nhất 150-200 từ), nhanh chóng giới thiệu một mâu thuẫn hoặc cơ hội. **QUAN TRỌNG:** Để dễ đọc, hãy chia đoạn văn thành nhiều đoạn nhỏ (khoảng 2-4 câu mỗi đoạn) bằng cách sử dụng ký tự xuống dòng (\\n). Kết thúc bằng một tình huống gay cấn (cliffhanger).\n`;
    
    if (nsfwSettings.erotica.enabled || nsfwSettings.violence.enabled || nsfwSettings.darkContent.enabled) {
        initialPrompt += `**Chế độ NSFW được kích hoạt:**\n`; 
        if (nsfwSettings.erotica.enabled) initialPrompt += `    * Khiêu dâm (Mức độ: ${nsfwSettings.erotica.level})\n`;
        if (nsfwSettings.violence.enabled) initialPrompt += `    * Bạo lực (Mức độ: ${nsfwSettings.violence.level})\n`;
        if (nsfwSettings.darkContent.enabled) initialPrompt += `    * Nội dung đen tối (Mức độ: ${nsfwSettings.darkContent.level})\n`;
    }
    
    initialPrompt += `\n**Yêu Cầu Về Phản Hồi (JSON Output):**\nCung cấp ` + "`narration`" + ` (dẫn truyện chính) và ` + "`newCodexEntries`" + ` (Bách Khoa Toàn Thư mới, nếu có).\n`;
    initialPrompt += `\nHãy bắt đầu câu chuyện cho nhân vật chính ${characterSetup.name || 'MC'}.`;

    const schema = { 
      type: "OBJECT",
      properties: {
        narration: { type: "STRING", description: "Phần dẫn truyện chính (đã bao gồm mọi lời thoại), mô tả bối cảnh, suy nghĩ nội tâm của nhân vật chính. Phải đủ dài, chi tiết và được chia thành các đoạn nhỏ bằng ký tự xuống dòng (\\n)." },
        newCodexEntries: {
            type: "ARRAY",
            description: "Các mục Bách Khoa Toàn Thư mới hoặc được cập nhật.",
            items: {
                type: "OBJECT",
                properties: {
                    name: { type: "STRING" },
                    type: { type: "STRING" },
                    description: { type: "STRING" }
                },
                required: ["name", "type", "description"]
            }
        }
      },
      required: ["narration"] 
    };

    const aiResponse = await callGeminiApi(initialPrompt, 'json', schema);
    if (aiResponse) {
      const newStoryParts = [];
      if (aiResponse.narration) {
        newStoryParts.push({ id: generateId(), type: 'narration', content: aiResponse.narration });
      }
      
      if (aiResponse.newCodexEntries && aiResponse.newCodexEntries.length > 0) {
        newStoryParts.push({ id: generateId(), type: 'codex_update', content: aiResponse.newCodexEntries });
      }
      setStory(prevStory => [...prevStory, ...newStoryParts]); 
      setCurrentPage('game');
    }
    setIsLoading(false); 
  };

  const handleSaveGame = () => {
    const saveData = {
      saveVersion: SAVE_FILE_VERSION,
      timestamp: new Date().toISOString(),
      worldSetup,
      characterSetup,
      entities,
      story, 
      nsfwSettings,
      generalSettings,
      codexEntries 
    };
    const jsonString = JSON.stringify(saveData, null, 2);
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    a.href = url;
    a.download = `ai_nhap_vai_save_${timestamp}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    displayToast("Đã lưu trò chơi!", "success");
  };

  const handleLoadGame = (event) => {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const loadedData = JSON.parse(e.target.result);
        if (!loadedData.saveVersion || !loadedData.worldSetup || !loadedData.characterSetup || !loadedData.story) {
          throw new Error("Tệp lưu trữ không hợp lệ hoặc bị hỏng.");
        }
        if (loadedData.saveVersion !== SAVE_FILE_VERSION) {
            displayToast(`Tệp lưu trữ từ phiên bản ${loadedData.saveVersion}. Phiên bản hiện tại là ${SAVE_FILE_VERSION}. Một số tính năng có thể không tương thích hoàn toàn.`, "warning", 7000);
        }

        setWorldSetup(loadedData.worldSetup);
        setCharacterSetup(loadedData.characterSetup);
        setEntities(loadedData.entities || []);
        setStory(loadedData.story); 
        setNsfwSettings(loadedData.nsfwSettings);
        setGeneralSettings(loadedData.generalSettings || { language: 'Tiếng Việt', defaultFontSize: '16px', theme: 'sáng', storyTheme: 'sáng' });
        setCodexEntries(loadedData.codexEntries || []); 

        setCurrentPage('game');
        displayToast("Đã tải trò chơi thành công!", "success");
      } catch (error) {
        console.error("Lỗi tải tệp lưu trữ:", error);
        displayToast(`Lỗi tải tệp: ${error.message}`, "error");
      }
    };
    reader.readAsText(file);
    event.target.value = null; 
  };


  // Light theme only styles
  const themeClass = 'bg-gray-100 text-gray-900';
  const componentBgClass = 'bg-white';
  const inputClass = `text-base bg-gray-50 border-gray-300 placeholder-gray-500 text-gray-900 focus:ring-indigo-500 focus:border-indigo-500`;
  const buttonClass = `px-4 py-2.5 rounded-lg shadow-md font-semibold text-base transition-all duration-150 ease-in-out focus:outline-none focus:ring-2 focus:ring-offset-2 disabled:opacity-70 disabled:cursor-not-allowed`;
  const primaryButtonClass = `${buttonClass} bg-indigo-600 hover:bg-indigo-700 text-white focus:ring-indigo-500`;
  const secondaryButtonClass = `${buttonClass} bg-gray-200 hover:bg-gray-300 text-gray-800 focus:ring-gray-400`;
  
  const renderPage = () => {
    if (!isAuthReady && Object.keys(firebaseConfig).length > 0) { 
      return <LoadingSpinner message="Đang kết nối và xác thực..." />;
    }
    switch (currentPage) {
      case 'home':
        return <HomePage setCurrentPage={setCurrentPage} userId={userId} handleLoadGame={handleLoadGame} primaryButtonClass={primaryButtonClass} secondaryButtonClass={secondaryButtonClass} componentBgClass={componentBgClass} />;
      case 'newCreation':
        return <NewCreationPage 
                  setCurrentPage={setCurrentPage}
                  worldSetup={worldSetup} setWorldSetup={setWorldSetup}
                  characterSetup={characterSetup} setCharacterSetup={setCharacterSetup}
                  entities={entities} setEntities={setEntities}
                  handleStartAdventure={handleStartAdventure} 
                  callGeminiApi={callGeminiApi}
                  isLoading={isLoading} setIsLoading={setIsLoading} 
                  setLoadingMessage={setLoadingMessage}
                  displayToast={displayToast}
                  primaryButtonClass={primaryButtonClass}
                  secondaryButtonClass={secondaryButtonClass}
                  inputClass={inputClass}
                  componentBgClass={componentBgClass}
                  setShowAnalysisModal={setShowAnalysisModal}
                  setAnalysisContent={setAnalysisContent}
                />;
      case 'game':
        return <GamePage 
                  story={story} setStory={setStory}
                  codexEntries={codexEntries} setCodexEntries={setCodexEntries} 
                  setCurrentPage={setCurrentPage}
                  callGeminiApi={callGeminiApi}
                  nsfwSettings={nsfwSettings}
                  generalSettings={generalSettings}
                  worldSetup={worldSetup} 
                  characterSetup={characterSetup} 
                  entities={entities} 
                  displayToast={displayToast}
                  handleSaveGame={handleSaveGame}
                  primaryButtonClass={primaryButtonClass}
                  secondaryButtonClass={secondaryButtonClass}
                  inputClass={inputClass}
                  componentBgClass={componentBgClass}
                  setGlobalLoading={setIsLoading} 
                  setGlobalLoadingMessage={setLoadingMessage}
                  setShowSummaryModal={setShowSummaryModal}
                  setSummaryContent={setSummaryContent}
                  setShowWorldEventsModal={setShowWorldEventsModal} 
                />;
      case 'apiSettings':
        return <ApiSettingsModal 
                  setCurrentPage={setCurrentPage} 
                  apiKey={apiKey} setApiKey={setApiKey}
                  useDefaultApiKey={useDefaultApiKey} setUseDefaultApiKey={setUseDefaultApiKey}
                  callGeminiApi={callGeminiApi} 
                  displayToast={displayToast}
                  primaryButtonClass={primaryButtonClass}
                  secondaryButtonClass={secondaryButtonClass}
                  inputClass={inputClass}
                  componentBgClass={componentBgClass}
                />;
      case 'nsfwSettings':
        return <NsfwSettingsModal 
                  setCurrentPage={setCurrentPage} 
                  nsfwSettings={nsfwSettings} setNsfwSettings={setNsfwSettings}
                  showNsfwWarning={showNsfwWarning} setShowNsfwWarning={setShowNsfwWarning}
                  displayToast={displayToast} 
                  primaryButtonClass={primaryButtonClass}
                  secondaryButtonClass={secondaryButtonClass}
                  componentBgClass={componentBgClass}
                />;
      case 'generalSettings':
        return <GeneralSettingsModal 
                  setCurrentPage={setCurrentPage} 
                  generalSettings={generalSettings} setGeneralSettings={setGeneralSettings}
                  displayToast={displayToast} 
                  primaryButtonClass={primaryButtonClass}
                  secondaryButtonClass={secondaryButtonClass}
                  inputClass={inputClass}
                  componentBgClass={componentBgClass}
                />;
      case 'tutorial':
        return <TutorialModal setCurrentPage={setCurrentPage} primaryButtonClass={primaryButtonClass} componentBgClass={componentBgClass} />;
      default:
        return <HomePage setCurrentPage={setCurrentPage} userId={userId} handleLoadGame={handleLoadGame} primaryButtonClass={primaryButtonClass} secondaryButtonClass={secondaryButtonClass} componentBgClass={componentBgClass} />;
    }
  };

  return (
    <div lang="vi" className={`${themeClass} min-h-screen font-['system-ui',_-apple-system,_BlinkMacSystemFont,_'Segoe_UI',_Roboto,_'Helvetica_Neue',_Arial,_sans-serif] transition-colors duration-300`} style={{ fontSize: generalSettings.defaultFontSize }}>
      <div className="container mx-auto p-4 sm:p-6 max-w-5xl"> 
        {isLoading && <LoadingSpinner message={loadingMessage} />} 
        {showToast.show && <Toast message={showToast.message} type={showToast.type} onClose={() => setShowToast({ ...showToast, show: false })} />}
        {showSummaryModal && <SummaryModal content={summaryContent} onClose={() => setShowSummaryModal(false)} primaryButtonClass={primaryButtonClass} componentBgClass={componentBgClass} />}
        {showWorldEventsModal && <WorldEventsModal story={story} onClose={() => setShowWorldEventsModal(false)} primaryButtonClass={primaryButtonClass} componentBgClass={componentBgClass} />}
        {showAnalysisModal && <AnalysisFeedbackModal content={analysisContent} onClose={() => setShowAnalysisModal(false)} primaryButtonClass={primaryButtonClass} componentBgClass={componentBgClass} />}
        {renderPage()}
      </div>
    </div>
  );
};


const HomePage = ({ setCurrentPage, userId, handleLoadGame, primaryButtonClass, secondaryButtonClass, componentBgClass }) => {
  const fileInputRef = useRef(null);

  const triggerFileInput = () => {
    fileInputRef.current.click();
  };

  return (
    <div className={`p-6 md:p-10 rounded-xl shadow-2xl ${componentBgClass} text-center space-y-6`}>
      <h1 className="text-4xl md:text-5xl font-bold text-indigo-600">Nhập Vai A.I Simulator</h1>
      <p className="text-lg md:text-xl text-gray-700">
        Tạo ra thế giới, nhân vật của riêng bạn và để AI dẫn dắt vào một cuộc phiêu lưu tương tác độc đáo!
      </p>
      {userId && <p className="text-xs text-gray-500">Phiên làm việc của: {userId.substring(0,10)}...</p>} 
      
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-6">
        <button onClick={() => setCurrentPage('newCreation')} className={`${primaryButtonClass} text-lg py-3`}>
          <PlusCircle size={22} className="inline mr-2 align-middle" /> Bắt Đầu Khởi Tạo Mới
        </button>
        <button onClick={triggerFileInput} className={`${primaryButtonClass} text-lg py-3 bg-green-600 hover:bg-green-700 focus:ring-green-500`}>
          <Upload size={22} className="inline mr-2 align-middle" /> Tải Lưu Trữ
        </button>
        <input type="file" ref={fileInputRef} onChange={handleLoadGame} accept=".json" className="hidden" />

        <button onClick={() => setCurrentPage('tutorial')} className={`${secondaryButtonClass} py-3`}>
          <HelpCircle size={20} className="inline mr-2 align-middle" /> Hướng Dẫn
        </button>
        <button onClick={() => setCurrentPage('apiSettings')} className={`${secondaryButtonClass} py-3`}>
          <Brain size={20} className="inline mr-2 align-middle" /> Thiết Lập API
        </button>
        <button onClick={() => setCurrentPage('nsfwSettings')} className={`${secondaryButtonClass} py-3`}>
          <AlertTriangle size={20} className="inline mr-2 align-middle" /> Chế Độ NSFW
        </button>
        <button onClick={() => setCurrentPage('generalSettings')} className={`${secondaryButtonClass} py-3`}>
          <Settings size={20} className="inline mr-2 align-middle" /> Cài Đặt Chung
        </button>
      </div>
    </div>
  );
};

const NewCreationPage = ({ 
  setCurrentPage, 
  worldSetup, setWorldSetup, 
  characterSetup, setCharacterSetup, 
  entities, setEntities, 
  handleStartAdventure, 
  callGeminiApi, isLoading, setIsLoading, setLoadingMessage, displayToast,
  primaryButtonClass, secondaryButtonClass, inputClass, componentBgClass,
  setShowAnalysisModal, setAnalysisContent 
}) => {
  const [activeSection, setActiveSection] = useState('world');
  const [showSuggestions, setShowSuggestions] = useState({ field: null, suggestions: [] });
  const [currentGeneratingField, setCurrentGeneratingField] = useState(null);
  const [isAnalyzingSetup, setIsAnalyzingSetup] = useState(false);


  const handleInputChange = (setter, field, value) => {
    setter(prev => ({ ...prev, [field]: value }));
  };

  const handleCharacterTraitChange = (id, field, value) => {
    setCharacterSetup(prev => ({
      ...prev,
      traits: prev.traits.map(trait => trait.id === id ? { ...trait, [field]: value } : trait)
    }));
  };

  const addCharacterTrait = () => {
    setCharacterSetup(prev => ({
      ...prev,
      traits: [...prev.traits, { id: generateId(), name: '', description: '' }]
    }));
  };

  const removeCharacterTrait = (id) => {
    setCharacterSetup(prev => ({
      ...prev,
      traits: prev.traits.filter(trait => trait.id !== id)
    }));
  };
  
  const handleEntityChange = (id, field, value) => {
    setEntities(prev => prev.map(entity => entity.id === id ? { ...entity, [field]: value } : entity));
  };

  const addEntity = () => {
    setEntities(prev => [...prev, { id: generateId(), type: 'NPC', name: '', description: '' }]);
  };

  const removeEntity = (id) => {
    setEntities(prev => prev.filter(entity => entity.id !== id));
  };

  const generateAISuggestions = async (field, currentContext = "", entityId = null, traitId = null, traitName = null) => { 
    const uniqueFieldKey = entityId ? `${field}-${entityId}` : (traitId ? `${field}-${traitId}` : field);
    setCurrentGeneratingField(uniqueFieldKey);
    setLoadingMessage("AI đang tạo gợi ý..."); 
    setIsLoading(true); 
    let prompt = "";
    let schema; 

    switch (field) {
      case 'worldTheme':
        prompt = "Tạo 3-5 chủ đề ngẫu nhiên, đậm chất tiểu thuyết mạng Trung Quốc (ví dụ: Tiên hiệp tu chân giới, Huyền huyễn dị thế đại lục, Đô thị dị năng thức tỉnh, Võng du thực tế ảo, Xuyên không nghịch thiên cải mệnh).";
        schema = { type: "OBJECT", properties: { suggestions: { type: "ARRAY", items: { type: "STRING" }}}, required: ["suggestions"] };
        break;
      case 'worldContext': 
        prompt = `Dựa trên chủ đề "${worldSetup.theme || 'chung chung'}" đậm chất tiểu thuyết mạng, hãy viết một đoạn mô tả bối cảnh chi tiết (khoảng 100-150 từ). Ví dụ: một tông môn ẩn thế với nội quy nghiêm ngặt và lịch sử ngàn năm, một thành phố hiện đại nơi các dị năng giả bí mật tranh đấu quyền lực, hoặc một thế giới game thực tế ảo vừa ra mắt đầy rẫy cơ hội và nguy hiểm. ${currentContext}`;
        schema = { type: "OBJECT", properties: { context: { type: "STRING", description: "Mô tả chi tiết về bối cảnh thế giới." } }, required: ["context"] };
        break;
      case 'worldAdvancedPrompt': 
        prompt = `Dựa trên chủ đề "${worldSetup.theme || 'chưa rõ'}" và bối cảnh "${worldSetup.context || 'chưa rõ'}", hãy tạo một "Prompt Nâng Cao" chi tiết (khoảng 150-200 từ) cho thế giới truyện này. Prompt này nên mô tả sâu hơn về các luật lệ đặc biệt của thế giới, các thế lực lớn, lịch sử ẩn giấu, hoặc các yếu tố độc đáo (ví dụ: hệ thống tu luyện, công nghệ, ma thuật, các chủng tộc đặc biệt, các vùng đất nguy hiểm/kỳ bí). Mục tiêu là cung cấp thêm chiều sâu cho AI khi kể chuyện.`;
        schema = { type: "OBJECT", properties: { advancedPrompt: { type: "STRING", description: "Prompt nâng cao chi tiết cho thế giới." } }, required: ["advancedPrompt"] };
        break;
      case 'worldStyle':
        prompt = `Gợi ý 3-5 phong cách/giọng văn độc đáo cho một câu chuyện tiểu thuyết mạng Trung Quốc, có thể kết hợp các yếu tố (ví dụ: Hài hước nhưng không kém phần bá đạo, Sử thi hào hùng bi tráng, Kinh dị tu chân giới rợn người). ${currentContext}`;
        schema = { type: "OBJECT", properties: { suggestions: { type: "ARRAY", items: { type: "STRING" }}}, required: ["suggestions"] };
        break;
      case 'characterName':
        prompt = `Dựa trên chủ đề "${worldSetup.theme || 'chưa có'}" và bối cảnh "${worldSetup.context || 'chưa có'}" của tiểu thuyết mạng, gợi ý 3-5 tên nhân vật chính (MC) bá đạo, có khí chất (ví dụ: Lâm Phàm, Tiêu Viêm, Hàn Lập, Diệp Mặc, Sở Phong, Mạnh Hạo). ${currentContext}`;
        schema = { type: "OBJECT", properties: { suggestions: { type: "ARRAY", items: { type: "STRING" }}}, required: ["suggestions"] };
        break;
      case 'characterBio':
        prompt = `Dựa trên tên "${characterSetup.name || 'chưa có'}", giới tính "${characterSetup.gender || 'chưa có'}", chủ đề thế giới "${worldSetup.theme || 'chưa có'}" của tiểu thuyết mạng, tạo một sơ lược MC (ngoại hình tuấn mỹ/bình thường nhưng ẩn chứa khí chất, tính cách kiên định/sát phạt quyết đoán/hơi 'vô sỉ', nguồn gốc tầm thường nhưng có kỳ ngộ hoặc bí mật kinh thiên). ${currentContext}`;
        schema = { type: "OBJECT", properties: { bio: { type: "STRING", description: "Mô tả chi tiết về tiểu sử nhân vật." } }, required: ["bio"] };
        break;
      case 'characterTraits': 
        prompt = `Dựa trên MC "${characterSetup.name || 'MC'}" trong thế giới "${worldSetup.theme || 'chung'}" theo phong cách tiểu thuyết mạng, gợi ý 3-5 tên đặc điểm/bàn tay vàng độc đáo (ví dụ: Hệ thống tu luyện bá đạo, Thần khí thượng cổ nhận chủ, Trùng sinh mang theo ký ức ngàn năm, Thể chất vạn kiếp bất멸, Linh hồn cường giả viễn cổ phụ thể). ${currentContext}`;
        schema = { type: "OBJECT", properties: { suggestions: { type: "ARRAY", items: { type: "STRING" }}}, required: ["suggestions"] };
        break;
      case 'characterTraitDescription': 
        prompt = `Cho nhân vật "${characterSetup.name || 'MC'}" trong một thế giới tiểu thuyết mạng với chủ đề "${worldSetup.theme || 'chưa rõ'}". Nhân vật này có đặc điểm/kỹ năng tên là "${traitName || 'chưa rõ'}". Hãy viết một mô tả ngắn gọn nhưng hấp dẫn (khoảng 2-3 câu) cho đặc điểm này, làm nổi bật sự độc đáo hoặc tiềm năng của nó.`;
        schema = { type: "OBJECT", properties: { description: { type: "STRING", description: "Mô tả ngắn cho đặc điểm nhân vật." } }, required: ["description"] };
        break;
      case 'characterGoal':
        prompt = `Dựa trên MC "${characterSetup.name || 'MC'}" và thế giới "${worldSetup.theme || 'chung'}" theo phong cách tiểu thuyết mạng, gợi ý 3-5 mục tiêu/động lực bá đạo, có khả năng phát triển thành một cốt truyện lớn (ví dụ: Đạp lên đỉnh phong võ đạo, Báo mối thù diệt môn, Tìm kiếm bí mật trường sinh bất tử, Bảo vệ hồng顏 tri kỷ thoát khỏi hiểm nguy, Khám phá chân tướng của thế giới này). ${currentContext}`;
        schema = { type: "OBJECT", properties: { suggestions: { type: "ARRAY", items: { type: "STRING" }}}, required: ["suggestions"] };
        break;
      case 'fullCharacter': 
        prompt = `Dựa trên thế giới có chủ đề "${worldSetup.theme || 'chưa rõ'}" và bối cảnh "${worldSetup.context || 'chưa rõ'}", hãy tạo một hồ sơ nhân vật chính (MC) hoàn chỉnh theo phong cách tiểu thuyết mạng. Bao gồm: tên, giới tính, một tiểu sử ngắn (ngoại hình, tính cách, nguồn gốc), 2 đặc điểm (mỗi đặc điểm có tên và mô tả ngắn), và một mục tiêu/động lực chính cho nhân vật.`;
        schema = {
            type: "OBJECT",
            properties: {
                name: { type: "STRING", description: "Tên nhân vật chính." },
                gender: { type: "STRING", description: "Giới tính nhân vật (Nam, Nữ, Khác)." },
                bio: { type: "STRING", description: "Tiểu sử ngắn của nhân vật (ngoại hình, tính cách, nguồn gốc)." },
                traits: {
                    type: "ARRAY",
                    description: "2 đặc điểm của nhân vật.",
                    items: {
                        type: "OBJECT",
                        properties: {
                            name: { type: "STRING", description: "Tên đặc điểm." },
                            description: { type: "STRING", description: "Mô tả ngắn cho đặc điểm." }
                        },
                        required: ["name", "description"]
                    }
                },
                goal: { type: "STRING", description: "Mục tiêu/Động lực chính của nhân vật." }
            },
            required: ["name", "gender", "bio", "traits", "goal"]
        };
        break;
      case 'entityDescription': 
         prompt = `Tạo mô tả chi tiết, đậm chất tiểu thuyết mạng cho thực thể loại "${currentContext.type || 'chưa rõ'}" tên là "${currentContext.name || 'chưa rõ'}" trong thế giới "${worldSetup.theme || 'chung'}". Mô tả nên bao gồm lai lịch bí ẩn, đặc điểm dị thường, vai trò quan trọng (có thể là cơ duyên hoặc hiểm họa cho MC), hoặc mối liên hệ với các tình tiết "trang bức", kỳ ngộ. ${currentContext.existingDesc ? `Mô tả hiện tại (có thể cải thiện): ${currentContext.existingDesc}` : ''}`;
         schema = { type: "OBJECT", properties: { description: { type: "STRING", description: "Mô tả chi tiết về thực thể." } }, required: ["description"] };
        break;
      default:
        setIsLoading(false); 
        setCurrentGeneratingField(null);
        return;
    }

    const aiResponse = await callGeminiApi(prompt, 'json', schema);
    if (aiResponse) {
      if (field === 'worldContext' && aiResponse.context) { 
        setWorldSetup(prev => ({ ...prev, context: aiResponse.context }));
      } else if (field === 'worldAdvancedPrompt' && aiResponse.advancedPrompt) { 
        setWorldSetup(prev => ({ ...prev, advancedPrompt: aiResponse.advancedPrompt }));
      } else if (field === 'characterBio' && aiResponse.bio) {
        setCharacterSetup(prev => ({ ...prev, bio: aiResponse.bio }));
      } else if (field === 'characterTraitDescription' && aiResponse.description && traitId) { 
        handleCharacterTraitChange(traitId, 'description', aiResponse.description);
      } else if (field === 'fullCharacter' && aiResponse.name) { 
        setCharacterSetup({
            name: aiResponse.name,
            gender: aiResponse.gender,
            bio: aiResponse.bio,
            traits: aiResponse.traits.map(t => ({ ...t, id: generateId() })), 
            goal: aiResponse.goal
        });
        displayToast("AI đã gợi ý một nhân vật hoàn chỉnh!", "success");
      }
      else if (field === 'entityDescription' && aiResponse.description && entityId) { 
         setEntities(prev => prev.map(e => e.id === entityId ? {...e, description: aiResponse.description} : e));
      } else if (aiResponse.suggestions && aiResponse.suggestions.length > 0) {
        setShowSuggestions({ field: uniqueFieldKey, suggestions: aiResponse.suggestions });
      } else {
        if (['worldContext', 'worldAdvancedPrompt', 'characterBio', 'characterTraitDescription', 'entityDescription', 'fullCharacter'].includes(field) && !aiResponse.suggestions) {
             displayToast("AI không thể tạo nội dung cho mục này lúc này.", "info");
        } else if (!aiResponse.suggestions) { 
            displayToast("AI không đưa ra được gợi ý nào hoặc có lỗi xảy ra.", "info");
        }
      }
    }
    setIsLoading(false); 
    setCurrentGeneratingField(null);
  };


  const applySuggestion = (fieldKey, suggestion) => { 
    const actualField = fieldKey.split('-')[0]; 

    if (actualField === 'worldTheme') setWorldSetup(prev => ({ ...prev, theme: suggestion }));
    else if (actualField === 'worldStyle') setWorldSetup(prev => ({ ...prev, style: suggestion }));
    else if (actualField === 'characterName') setCharacterSetup(prev => ({ ...prev, name: suggestion }));
    else if (actualField === 'characterGoal') setCharacterSetup(prev => ({ ...prev, goal: suggestion }));
    else if (actualField === 'characterTraits') { 
        const emptyTraitIndex = characterSetup.traits.findIndex(t => !t.name && !t.description);
        if(emptyTraitIndex !== -1) {
            handleCharacterTraitChange(characterSetup.traits[emptyTraitIndex].id, 'name', suggestion);
        } else {
            setCharacterSetup(prev => ({...prev, traits: [...prev.traits, {id: generateId(), name: suggestion, description: ''}]}));
        }
    }
    setShowSuggestions({ field: null, suggestions: [] });
  };

  const handleAnalyzeSetup = async () => {
    if (isAnalyzingSetup) return;
    setIsAnalyzingSetup(true);
    setIsLoading(true);
    setLoadingMessage("AI đang phân tích thiết lập...");

    let analysisPrompt = "Bạn là một biên tập viên truyện chuyên nghiệp. Hãy phân tích thiết lập thế giới và nhân vật sau đây cho một câu chuyện tương tác theo phong cách tiểu thuyết mạng Trung Quốc. Đưa ra nhận xét về:\n";
    analysisPrompt += "- Tính nhất quán tổng thể.\n";
    analysisPrompt += "- Các điểm mạnh, yếu tố tiềm năng, thú vị.\n";
    analysisPrompt += "- Các mâu thuẫn tiềm ẩn hoặc những điểm chưa logic.\n";
    analysisPrompt += "- Gợi ý 2-3 câu hỏi hoặc đề xuất cụ thể để người dùng có thể cải thiện, làm sâu sắc thêm, hoặc khai thác các yếu tố này.\n\n";
    analysisPrompt += "**THIẾT LẬP THẾ GIỚI:**\n";
    analysisPrompt += `- Chủ đề: ${worldSetup.theme || '(chưa có)'}\n`;
    analysisPrompt += `- Bối cảnh: ${worldSetup.context || '(chưa có)'}\n`;
    analysisPrompt += `- Phong cách: ${worldSetup.style || '(chưa có)'}\n`;
    analysisPrompt += `- Prompt Nâng Cao: ${worldSetup.advancedPrompt || '(không có)'}\n\n`;
    analysisPrompt += "**THIẾT LẬP NHÂN VẬT CHÍNH:**\n";
    analysisPrompt += `- Tên: ${characterSetup.name || '(chưa có)'}\n`;
    analysisPrompt += `- Giới tính: ${characterSetup.gender || '(chưa có)'}\n`;
    analysisPrompt += `- Sơ lược: ${characterSetup.bio || '(chưa có)'}\n`;
    analysisPrompt += `- Đặc điểm: ${characterSetup.traits.filter(t => t.name).map(t => `${t.name} (${t.description || 'không mô tả'})`).join('; ') || '(chưa có)'}\n`;
    analysisPrompt += `- Mục tiêu: ${characterSetup.goal || '(chưa có)'}\n\n`;
    if (entities.length > 0) {
        analysisPrompt += "**CÁC THỰC THỂ KHÁC:**\n";
        entities.forEach(e => {
            analysisPrompt += `- ${e.type} "${e.name}": ${e.description || '(không mô tả)'}\n`;
        });
    }
    analysisPrompt += "\nPhân tích của bạn (viết bằng tiếng Việt, tập trung vào việc đưa ra lời khuyên hữu ích):";

    const feedback = await callGeminiApi(analysisPrompt, 'text');
    setIsAnalyzingSetup(false);
    setIsLoading(false);

    if (feedback) {
        setAnalysisContent(feedback);
        setShowAnalysisModal(true);
    } else {
        displayToast("AI không thể phân tích thiết lập lúc này.", "error");
    }
  };


  const worldStyles = ["Sảng văn", "Tiên hiệp", "Huyền huyễn", "Đô thị dị năng", "Võng du", "Xuyên không/Trùng sinh", "Hài hước", "Nghiêm túc", "Kỳ ảo", "Kinh dị", "Lãng mạn", "Sử thi", "Khoa học viễn tưởng đen tối", "Trinh thám siêu nhiên"];
  const genders = ["Nam", "Nữ", "Khác", "Để AI quyết định"];
  const entityTypes = ["NPC", "Vật phẩm", "Địa điểm", "Tổ chức", "Phe phái", "Công pháp/Kỹ năng", "Linh thú/Quái vật", "Khái niệm/Luật lệ thế giới"];
  const storytellingTemplates = ["Mặc định", "Sảng văn - Gian thương Tận thế"];

  const labelClass = "block mb-1.5 font-medium text-gray-700"; 
  const sectionTitleClass = "text-xl font-semibold border-b border-gray-300 pb-2 mb-4 text-gray-800";


  return (
    <div className={`p-4 sm:p-6 rounded-xl shadow-xl ${componentBgClass} space-y-6`}>
      <div className="flex justify-between items-center mb-4">
        <h2 className="text-2xl sm:text-3xl font-semibold text-indigo-600">Bắt Đầu Khởi Tạo Mới</h2>
        <button onClick={() => setCurrentPage('home')} className={`${secondaryButtonClass} p-2 rounded-full`}><X size={20}/></button>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-gray-300 pb-3 mb-6 items-center">
        {['world', 'character', 'entities'].map((sec) => (
          <button
            key={sec}
            onClick={() => setActiveSection(sec)}
            className={`px-4 py-2 rounded-t-lg font-medium transition-colors text-sm sm:text-base ${activeSection === sec ? 'bg-indigo-500 text-white' : 'bg-gray-200 hover:bg-gray-300 text-gray-800'}`}
          >
            {sec === 'world' ? 'Thế Giới' : sec === 'character' ? 'Nhân Vật Chính' : 'Thực Thể'}
          </button>
        ))}
         <button 
            onClick={handleAnalyzeSetup} 
            className={`${secondaryButtonClass} ml-auto text-sm px-3 py-2 flex items-center`} 
            disabled={isLoading || isAnalyzingSetup}
        >
            <Edit3 size={16} className="inline mr-1.5" /> ✨ AI Phân Tích Thiết Lập
            {isAnalyzingSetup && <LoadingSpinner inline={true} size="sm" />}
        </button>
      </div>

      {activeSection === 'world' && (
        <div className="space-y-5 animate-fadeIn">
          <h3 className={sectionTitleClass}>1. Thiết Lập Thế Giới</h3>
           <div>
            <label className={labelClass}>Phong cách Kể chuyện (Khuôn mẫu):</label>
            <select value={worldSetup.storytellingTemplate} onChange={(e) => handleInputChange(setWorldSetup, 'storytellingTemplate', e.target.value)} className={`flex-grow ${inputClass} rounded-md p-2.5 w-full`}>
                {storytellingTemplates.map(template => <option key={template} value={template}>{template}</option>)}
            </select>
          </div>
          <div>
            <label className={labelClass}>Chủ đề:</label>
            <div className="flex items-center space-x-2">
              <input type="text" value={worldSetup.theme} onChange={(e) => handleInputChange(setWorldSetup, 'theme', e.target.value)} className={`flex-grow ${inputClass} rounded-md p-2.5`} />
              <button onClick={() => generateAISuggestions('worldTheme')} className={`${secondaryButtonClass} whitespace-nowrap px-3`} disabled={isLoading && currentGeneratingField === 'worldTheme'}>
                {isLoading && currentGeneratingField === 'worldTheme' ? <LoadingSpinner inline={true} size="sm" /> : "Tạo AI"}
              </button>
            </div>
            {showSuggestions.field === 'worldTheme' && <SuggestionPopup suggestions={showSuggestions.suggestions} onSelect={(s) => applySuggestion('worldTheme', s)} onClose={() => setShowSuggestions({ field: null, suggestions: [] })} />}
          </div>
          <div> 
            <label className={labelClass}>Bối cảnh:</label>
            <div className="relative">
              <textarea 
                value={worldSetup.context} 
                onChange={(e) => handleInputChange(setWorldSetup, 'context', e.target.value)} 
                rows="5" 
                className={`w-full ${inputClass} rounded-md p-2.5 pr-28`}  
                placeholder="Mô tả chi tiết về bối cảnh thế giới, ví dụ: một tông môn ẩn thế, một thành phố hiện đại với nhiều bí ẩn, một thế giới game mới..."
              />
              <button 
                onClick={() => generateAISuggestions('worldContext', `Chủ đề hiện tại: ${worldSetup.theme}`)} 
                className={`${secondaryButtonClass} absolute right-2 bottom-2 whitespace-nowrap px-3 py-1.5 text-sm`} 
                disabled={isLoading && currentGeneratingField === 'worldContext'}
              >
                {isLoading && currentGeneratingField === 'worldContext' ? <LoadingSpinner inline={true} size="sm" /> : "Tạo AI"}
              </button>
            </div>
          </div>
          <div>
            <label className={labelClass}>Phong cách/Giọng văn:</label>
            <div className="flex items-center space-x-2">
              <select value={worldSetup.style} onChange={(e) => handleInputChange(setWorldSetup, 'style', e.target.value)} className={`flex-grow ${inputClass} rounded-md p-2.5`}>
                {worldStyles.map(style => <option key={style} value={style}>{style}</option>)}
              </select>
              <button onClick={() => generateAISuggestions('worldStyle')} className={`${secondaryButtonClass} whitespace-nowrap px-3`} disabled={isLoading && currentGeneratingField === 'worldStyle'}>
                 {isLoading && currentGeneratingField === 'worldStyle' ? <LoadingSpinner inline={true} size="sm" /> : "Tạo AI"}
              </button>
            </div>
            {showSuggestions.field === 'worldStyle' && <SuggestionPopup suggestions={showSuggestions.suggestions} onSelect={(s) => applySuggestion('worldStyle', s)} onClose={() => setShowSuggestions({ field: null, suggestions: [] })} />}
          </div>
          <div> 
            <label className={labelClass}>Prompt Nâng Cao (Tùy chọn):</label>
            <div className="relative">
              <textarea 
                value={worldSetup.advancedPrompt} 
                onChange={(e) => handleInputChange(setWorldSetup, 'advancedPrompt', e.target.value)} 
                rows="4" 
                className={`${inputClass} w-full rounded-md p-2.5 pr-36`} 
                placeholder="Mô tả chi tiết luật lệ thế giới, phe phái, lịch sử, công nghệ/ma thuật..."
              />
              <button 
                onClick={() => generateAISuggestions('worldAdvancedPrompt')} 
                className={`${secondaryButtonClass} absolute right-2 bottom-2 whitespace-nowrap px-2 py-1.5 text-xs`} 
                disabled={isLoading && currentGeneratingField === 'worldAdvancedPrompt'}
              >
                <Sparkles size={14} className="inline mr-1" /> AI Tạo Prompt
              </button>
            </div>
            <button onClick={() => displayToast("Ví dụ: 'Thế giới này vận hành dựa trên Ngũ Hành tương sinh tương khắc. Các tu luyện giả hấp thụ linh khí từ các nguyên tố tự nhiên. Có 5 đại tông môn đứng đầu, mỗi tông môn chuyên về một hành. Giữa các tông môn vừa hợp tác vừa cạnh tranh khốc liệt.'", "info", 15000)} className={`${secondaryButtonClass} mt-2 text-sm px-3`}>Xem gợi ý</button>
          </div>
        </div>
      )}

      {activeSection === 'character' && (
        <div className="space-y-5 animate-fadeIn">
            <div className="flex justify-between items-center">
                 <h3 className={sectionTitleClass}>2. Thiết Lập Nhân Vật Chính</h3>
                 <button 
                    onClick={() => generateAISuggestions('fullCharacter')} 
                    className={`${primaryButtonClass} text-sm px-3 py-2`}
                    disabled={isLoading && currentGeneratingField === 'fullCharacter'}
                >
                    <Sparkles size={16} className="inline mr-1.5" /> AI Gợi Ý Toàn Bộ Nhân Vật
                </button>
            </div>
          <div>
            <label className={labelClass}>Tên:</label>
            <div className="flex items-center space-x-2">
              <input type="text" value={characterSetup.name} onChange={(e) => handleInputChange(setCharacterSetup, 'name', e.target.value)} className={`flex-grow ${inputClass} rounded-md p-2.5`} />
              <button onClick={() => generateAISuggestions('characterName', `Chủ đề: ${worldSetup.theme}, Bối cảnh: ${worldSetup.context}`)} className={`${secondaryButtonClass} whitespace-nowrap px-3`} disabled={isLoading && currentGeneratingField === 'characterName'}>
                 {isLoading && currentGeneratingField === 'characterName' ? <LoadingSpinner inline={true} size="sm" /> : "Tạo AI"}
              </button>
            </div>
            {showSuggestions.field === 'characterName' && <SuggestionPopup suggestions={showSuggestions.suggestions} onSelect={(s) => applySuggestion('characterName', s)} onClose={() => setShowSuggestions({ field: null, suggestions: [] })} />}
          </div>
          <div>
            <label className={labelClass}>Giới tính:</label>
             <div className="flex items-center space-x-2">
                <select value={characterSetup.gender} onChange={(e) => handleInputChange(setCharacterSetup, 'gender', e.target.value)} className={`flex-grow ${inputClass} rounded-md p-2.5`}>
                    {genders.map(g => <option key={g} value={g}>{g}</option>)}
                </select>
            </div>
          </div>
          <div>
            <label className={labelClass}>Sơ lược (Ngoại hình, Tính cách, Nguồn gốc):</label>
            <div className="relative">
                <textarea value={characterSetup.bio} onChange={(e) => handleInputChange(setCharacterSetup, 'bio', e.target.value)} rows="4" className={`${inputClass} w-full rounded-md p-2.5 pr-24`}></textarea>
                <button onClick={() => generateAISuggestions('characterBio', `Tên: ${characterSetup.name}, Giới tính: ${characterSetup.gender}, Chủ đề: ${worldSetup.theme}`)} className={`${secondaryButtonClass} absolute right-2 bottom-2 whitespace-nowrap px-3`} disabled={isLoading && currentGeneratingField === 'characterBio'}>
                    {isLoading && currentGeneratingField === 'characterBio' ? <LoadingSpinner inline={true} size="sm" /> : "Tạo AI"}
                </button>
            </div>
          </div>
          <div> 
            <label className={labelClass}>Đặc điểm (Thiên phú/Kỹ năng/Vật phẩm khởi đầu...):</label>
            {characterSetup.traits.map((trait) => ( 
              <div key={trait.id} className="space-y-1.5 mb-3 p-2.5 border border-gray-200 rounded-md">
                <div className="flex items-center space-x-2">
                  <input type="text" placeholder="Tên đặc điểm" value={trait.name} onChange={(e) => handleCharacterTraitChange(trait.id, 'name', e.target.value)} className={`${inputClass} rounded-md p-2.5 w-2/5`} />
                  <input type="text" placeholder="Mô tả ngắn" value={trait.description} onChange={(e) => handleCharacterTraitChange(trait.id, 'description', e.target.value)} className={`${inputClass} rounded-md p-2.5 flex-grow`} />
                  <button onClick={() => removeCharacterTrait(trait.id)} className={`${secondaryButtonClass} p-2.5 text-red-500 hover:bg-red-500 hover:text-white`}><Trash2 size={18}/></button>
                </div>
                {trait.name && ( 
                    <button 
                        onClick={() => generateAISuggestions('characterTraitDescription', '', null, trait.id, trait.name)} 
                        className={`${secondaryButtonClass} text-xs px-2 py-1`}
                        disabled={isLoading && currentGeneratingField === `characterTraitDescription-${trait.id}`}
                    >
                       <Sparkles size={12} className="inline mr-1" /> AI Mô Tả Đặc Điểm Này
                    </button>
                )}
              </div>
            ))}
            <div className="flex gap-2 mt-1">
                <button onClick={addCharacterTrait} className={`${secondaryButtonClass} px-3`}>Thêm Đặc Điểm</button>
                <button onClick={() => generateAISuggestions('characterTraits', `Nhân vật: ${characterSetup.name}, Thế giới: ${worldSetup.theme}`)} className={`${secondaryButtonClass} px-3`} disabled={isLoading && currentGeneratingField === 'characterTraits'}>
                    {isLoading && currentGeneratingField === 'characterTraits' ? <LoadingSpinner inline={true} size="sm" /> : "Gợi Ý Tên Đặc Điểm"}
                </button>
            </div>
            {showSuggestions.field === 'characterTraits' && <SuggestionPopup suggestions={showSuggestions.suggestions} onSelect={(s) => applySuggestion('characterTraits', s)} onClose={() => setShowSuggestions({ field: null, suggestions: [] })} />}
          </div>
          <div>
            <label className={labelClass}>Mục tiêu/Động lực của nhân vật:</label>
            <div className="flex items-center space-x-2">
              <input type="text" value={characterSetup.goal} onChange={(e) => handleInputChange(setCharacterSetup, 'goal', e.target.value)} className={`flex-grow ${inputClass} rounded-md p-2.5`} />
              <button onClick={() => generateAISuggestions('characterGoal', `Nhân vật: ${characterSetup.name}, Thế giới: ${worldSetup.theme}`)} className={`${secondaryButtonClass} whitespace-nowrap px-3`} disabled={isLoading && currentGeneratingField === 'characterGoal'}>
                {isLoading && currentGeneratingField === 'characterGoal' ? <LoadingSpinner inline={true} size="sm" /> : "Tạo AI"}
              </button>
            </div>
            {showSuggestions.field === 'characterGoal' && <SuggestionPopup suggestions={showSuggestions.suggestions} onSelect={(s) => applySuggestion('characterGoal', s)} onClose={() => setShowSuggestions({ field: null, suggestions: [] })} />}
          </div>
        </div>
      )}

      {activeSection === 'entities' && (
        <div className="space-y-5 animate-fadeIn">
          <h3 className={sectionTitleClass}>3. Thêm Thực Thể/Đối Tượng</h3>
          {entities.map((entity, index) => (
            <div key={entity.id} className={`p-3.5 rounded-lg border space-y-3 bg-gray-50/50 border-gray-300`}>
              <div className="flex justify-between items-center">
                <h4 className="font-medium text-gray-800">Thực thể #{index + 1}</h4>
                <button onClick={() => removeEntity(entity.id)} className={`${secondaryButtonClass} p-2 text-red-500 hover:bg-red-500 hover:text-white`}><Trash2 size={16}/></button>
              </div>
              <div>
                <label className={`text-sm mb-1 ${labelClass}`}>Loại thực thể:</label>
                <select value={entity.type} onChange={(e) => handleEntityChange(entity.id, 'type', e.target.value)} className={`${inputClass} w-full rounded-md p-2.5`}>
                  {entityTypes.map(type => <option key={type} value={type}>{type}</option>)}
                </select>
              </div>
              <div>
                <label className={`text-sm mb-1 ${labelClass}`}>Từ khóa/Tên thực thể:</label>
                <input type="text" value={entity.name} onChange={(e) => handleEntityChange(entity.id, 'name', e.target.value)} className={`${inputClass} w-full rounded-md p-2.5`} />
              </div>
              <div>
                <label className={`text-sm mb-1 ${labelClass}`}>Mô tả chi tiết:</label>
                <div className="relative">
                    <textarea value={entity.description} onChange={(e) => handleEntityChange(entity.id, 'description', e.target.value)} rows="3" className={`${inputClass} w-full rounded-md p-2.5 pr-24`}></textarea>
                    <button 
                      onClick={() => generateAISuggestions('entityDescription', { type: entity.type, name: entity.name, existingDesc: entity.description }, entity.id)} 
                      className={`${secondaryButtonClass} absolute right-1.5 bottom-1.5 text-xs whitespace-nowrap px-2.5 py-1.5`}
                      disabled={isLoading && currentGeneratingField === `entityDescription-${entity.id}`}
                    >
                      {isLoading && currentGeneratingField === `entityDescription-${entity.id}` ? <LoadingSpinner inline={true} size="sm"/> : "Tạo AI"}
                    </button>
                </div>
              </div>
            </div>
          ))}
          <button onClick={addEntity} className={`${secondaryButtonClass} px-3`}>Thêm Thực Thể/Đối Tượng</button>
        </div>
      )}

      <div className="flex flex-col sm:flex-row justify-end items-center pt-8 mt-4 border-t border-gray-300">
        <button onClick={handleStartAdventure} className={`${primaryButtonClass} w-full sm:w-auto text-lg py-3 px-6`} disabled={isLoading || isAnalyzingSetup}>
          {(isLoading && !isAnalyzingSetup && currentGeneratingField === null) || (isAnalyzingSetup && isLoading) ? <LoadingSpinner inline={true} /> : 'Khởi Tạo Cuộc Phiêu Lưu'}
        </button>
      </div>
    </div>
  );
};

const SuggestionPopup = ({ suggestions, onSelect, onClose }) => ( 
  <div className={`absolute z-20 mt-1 w-full rounded-md shadow-lg bg-white border border-gray-200`}>
    <ul className="max-h-48 overflow-auto rounded-md py-1 text-base ring-1 ring-black ring-opacity-5 focus:outline-none sm:text-sm">
      {suggestions.map((suggestion, index) => (
        <li
          key={index}
          onClick={() => onSelect(suggestion)}
          className={`cursor-pointer select-none relative py-2 px-3 text-gray-900 hover:bg-gray-100`}
        >
          <span className="block truncate">{typeof suggestion === 'string' ? suggestion : JSON.stringify(suggestion)}</span>
        </li>
      ))}
    </ul>
    <button onClick={onClose} className={`block w-full text-center p-2 text-sm text-gray-600 hover:text-gray-800`}>Đóng</button>
  </div>
);

// New component to render narration with special dialogue formatting
const NarrationRenderer = ({ text }) => {
    // Regex to find dialogue in quotes. It handles both “...” and "..."
    const dialogueRegex = /(“[^”]+”|"[^"]+")/g;
    const parts = text.split(dialogueRegex).filter(part => part);

    return (
        <>
            {parts.map((part, index) => {
                if (dialogueRegex.test(part)) {
                    // This is a dialogue part
                    return (
                        <p key={index} className="pl-6 pr-2 italic text-gray-800 my-2">
                           {part}
                        </p>
                    );
                } else {
                    // This is a narration part, may contain newlines
                    return part.split('\n').map((line, lineIndex) => (
                        <p key={`${index}-${lineIndex}`} className="mb-2 break-words">
                            {line}
                        </p>
                    ));
                }
            })}
        </>
    );
};


const GamePage = ({ 
  story, setStory, 
  codexEntries, setCodexEntries, 
  setCurrentPage, 
  callGeminiApi, 
  nsfwSettings, generalSettings, worldSetup, characterSetup, entities: initialEntities, 
  displayToast, handleSaveGame,
  primaryButtonClass, secondaryButtonClass, inputClass, componentBgClass,
  setGlobalLoading, setGlobalLoadingMessage,
  setShowSummaryModal, setSummaryContent,
  setShowWorldEventsModal
}) => {
  const [customAction, setCustomAction] = useState('');
  const [activeModal, setActiveModal] = useState(null); 
  const storyContainerRef = React.useRef(null);
  const [lastAddedStoryIds, setLastAddedStoryIds] = useState([]);
  const [isTurnProcessing, setIsTurnProcessing] = useState(false); 
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [isGeneratingEvent, setIsGeneratingEvent] = useState(false); 
  const [isSuggestingAction, setIsSuggestingAction] = useState(false); 

  const storyThemeClasses = {
    'sáng': 'bg-gray-50 text-gray-900',
    'tối': 'bg-gray-800 text-gray-200',
    'giấy vàng': 'bg-amber-50 text-gray-800'
  };

  useEffect(() => {
    if (storyContainerRef.current) {
      const lastChild = storyContainerRef.current.lastElementChild;
      if (lastChild) {
        lastChild.scrollIntoView({ behavior: "smooth", block: "end" });
      } else {
        storyContainerRef.current.scrollTop = storyContainerRef.current.scrollHeight;
      }
    }
  }, [story]);

  useEffect(() => {
    const baseCodex = [];
    if (characterSetup.name) {
      baseCodex.push({id: generateId(), name: characterSetup.name, type: 'Nhân vật chính', description: characterSetup.bio || "Thông tin chưa được hé lộ.", read: true});
    }
    characterSetup.traits.forEach(trait => {
      if (trait.name) {
        baseCodex.push({id: generateId(), name: trait.name, type: 'Đặc điểm MC', description: trait.description || "Bí ẩn chưa được khám phá.", read: true});
      }
    });
    initialEntities.forEach(entity => {
      if (entity.name) {
        baseCodex.push({id: generateId(), name: entity.name, type: entity.type, description: entity.description || "Một thực thể bí ẩn.", read: true});
      }
    });

    const storyCodexUpdates = [];
    story.forEach(part => {
        if (part.type === 'codex_update' && Array.isArray(part.content)) {
            storyCodexUpdates.push(...part.content.map(entry => ({ ...entry, id: generateId(), read: false })));
        }
    });
    
    setCodexEntries(prevCodex => {
        const combined = prevCodex && prevCodex.length > 0 ? [...prevCodex] : [...baseCodex];
        
        storyCodexUpdates.forEach(newEntry => {
            if (!combined.some(existing => existing.name === newEntry.name && existing.type === newEntry.type)) {
                combined.push(newEntry);
            } else {
                const existingIndex = combined.findIndex(ex => ex.name === newEntry.name && ex.type === newEntry.type);
                if (newEntry.description && (!combined[existingIndex].description || newEntry.description.length > combined[existingIndex].description.length)) {
                    combined[existingIndex].description = newEntry.description;
                    combined[existingIndex].read = false; 
                }
            }
        });

        const uniqueEntriesMap = new Map();
        combined.forEach(item => {
            const key = `${item.name}-${item.type}`;
            const existing = uniqueEntriesMap.get(key);
            if (!existing) {
                 uniqueEntriesMap.set(key, item);
            } else {
                let readStatus = existing.read || item.read || false;
                let currentDescription = existing.description || "";
                let newDescription = item.description || "";

                if (newDescription.length > currentDescription.length) {
                    currentDescription = newDescription;
                    if (existing.description !== newDescription) readStatus = false; 
                }
                 uniqueEntriesMap.set(key, {...item, description: currentDescription, read: readStatus });
            }
        });
        return Array.from(uniqueEntriesMap.values());
    });
  }, [characterSetup, initialEntities, story, setCodexEntries]); 


  const handlePlayerAction = async (actionText) => { 
    if (isTurnProcessing || isSummarizing || isGeneratingEvent || isSuggestingAction) return; 
    setIsTurnProcessing(true); 
    setGlobalLoading(true); 
    setGlobalLoadingMessage("AI đang xử lý hành động của bạn...");
    setLastAddedStoryIds([]); 
    
    const recentStoryParts = story
        .filter(part => part.type === 'narration' || part.type === 'choice')
        .slice(-5); 

    let contextForAI = recentStoryParts.map(s_part => {
        if (s_part.type === 'narration') return `[Lời dẫn truyện gần đây]: ${s_part.content}`;
        if (s_part.type === 'choice') return `(Lượt trước, ${characterSetup.name || 'MC'} đã làm/nói: "${s_part.content}")`; 
        return '';
    }).join('\n\n');

    let actionPrompt = `**Bối Cảnh Gần Đây Nhất:**\n${contextForAI}\n\n`;
    
    if (worldSetup.storytellingTemplate === "Sảng văn - Gian thương Tận thế") {
        actionPrompt += `**NHẮC LẠI KHUÔN MẪU PHONG CÁCH (BẮT BUỘC TUÂN THỦ NGHIÊM NGẶT):**
1.  **Ngôi kể & Giọng văn:** Luôn theo sát suy nghĩ của MC. Giọng văn trực tiếp, bá đạo.
2.  **Nhịp độ & Cấu trúc:** Nhịp độ CỰC NHANH. Giải quyết mâu thuẫn gọn lẹ. Luôn theo chu trình: Gặp vấn đề -> MC thể hiện sức mạnh -> Kẻ địch bị sốc/bị tiêu diệt -> MC thu lợi.
3.  **Xây dựng Nhân vật:** MC phải thực dụng, thông minh, bá đạo. Nhân vật nữ mới phải xinh đẹp và nhanh chóng bị khuất phục. Phản diện mới phải ngông cuồng và làm nền cho MC.
4.  **Miêu tả & Đối thoại:** Tập trung vào hành động, biểu cảm gây sốc, vẻ đẹp của nhân vật nữ. Đối thoại ngắn gọn, thể hiện quyền lực của MC.
5.  **QUY TẮC CHUNG:** Vẫn phải duy trì tính nhất quán, không lặp lại nội dung.
`;
    } else {
        // Default reminder prompt
        actionPrompt += `**QUY TẮC VÀNG CỦA GAME MASTER (BẮT BUỘC TUÂN THỦ NGHIÊM NGẶT):**
1.  **NHẤT QUÁN TUYỆT ĐỐI:** Duy trì tính nhất quán với tất cả các chi tiết đã thiết lập.
2.  **TUYỆT ĐỐI CẤM LẶP LẠI NỘI DUNG:** Mỗi lượt kể phải mang đến thông tin và diễn biến MỚI.
3.  **PHÁT TRIỂN LOGIC:** Sự tiến bộ của MC phải hợp lý.
4.  **ĐỊNH DẠNG LỜI THOẠI:** Khi một nhân vật nói, hãy cố gắng đặt câu thoại đó trên một dòng riêng biệt.
`;
    }

    actionPrompt += `**Thông Tin Hiện Tại Cần Nhớ (Không Lặp Lại Trong Lời Kể):**\n`;
    actionPrompt += `* **Thế giới:** Chủ đề - ${worldSetup.theme}, Phong cách - ${worldSetup.style}.\n`;
    actionPrompt += `* **MC:** ${characterSetup.name}, Giới tính: ${characterSetup.gender}, Mục tiêu: ${characterSetup.goal}.\n`;
    actionPrompt += `    * Đặc điểm MC hiện tại: ${characterSetup.traits.filter(t=>t.name).map(t => `${t.name}`).join('; ') || 'Không có'}\n`;
    
    actionPrompt += `\n**Hành Động/Lời Nói Mới Của Người Chơi (${characterSetup.name || 'MC'}):** "${actionText}"\n\n`;
    actionPrompt += `**Yêu Cầu AI:**\n`;
    actionPrompt += `1.  **TIẾP TỤC CÂU CHUYỆN MỘT CÁCH MỚI MẺ, CHI TIẾT VÀ LOGIC** dựa trên hành động/lời nói MỚI của người chơi. **Đoạn narration phải dài ít nhất 100-150 từ.** **QUAN TRỌNG:** Để dễ đọc, hãy chia đoạn văn thành nhiều đoạn nhỏ (khoảng 2-4 câu mỗi đoạn) bằng cách sử dụng ký tự xuống dòng (\\n).\n`;
    actionPrompt += `2.  Nếu giới thiệu nhân vật, vật phẩm, địa điểm, hoặc khái niệm mới, hãy cung cấp thông tin cho mục `+"`newCodexEntries`"+`.\n`;
    
    if (nsfwSettings.erotica.enabled || nsfwSettings.violence.enabled || nsfwSettings.darkContent.enabled) {
        actionPrompt += `3.  Nếu phù hợp, lồng ghép các yếu tố NSFW.\n`; 
    }
    actionPrompt += `Hãy trả về kết quả dưới dạng JSON.`;


    const schema = { 
      type: "OBJECT",
      properties: {
        narration: { type: "STRING", description: "Phần dẫn truyện chính (đã bao gồm mọi lời thoại), mô tả bối cảnh, hành động, suy nghĩ nội tâm của MC. Phải đủ dài, chi tiết và được chia thành các đoạn nhỏ bằng ký tự xuống dòng (\\n)." },
        newCodexEntries: { type: "ARRAY", items: { type: "OBJECT", properties: { name: { type: "STRING" }, type: { type: "STRING" }, description: { type: "STRING" }}, required: ["name", "type", "description"] }}
      },
      required: ["narration"] 
    };

    const aiResponse = await callGeminiApi(actionPrompt, 'json', schema);
    setIsTurnProcessing(false); 
    setGlobalLoading(false);

    if (aiResponse) {
      const currentTurnStoryParts = [];
      const currentTurnStoryIds = [];

      currentTurnStoryParts.push({ id: generateId(), type: 'choice', content: actionText }); 

      if (aiResponse.narration) {
        const id = generateId();
        currentTurnStoryParts.push({ id, type: 'narration', content: aiResponse.narration });
        currentTurnStoryIds.push(id);
      }
      
      if (aiResponse.newCodexEntries && aiResponse.newCodexEntries.length > 0) {
        currentTurnStoryParts.push({ id: generateId(), type: 'codex_update', content: aiResponse.newCodexEntries });
      }

      setStory(prev => [...prev, ...currentTurnStoryParts]);
      setLastAddedStoryIds(currentTurnStoryIds); 
      setCustomAction('');
    }
  };

  const handleCustomActionSubmit = () => { 
    if (customAction.trim() === '' || isTurnProcessing || isSummarizing || isGeneratingEvent || isSuggestingAction) return; 
    handlePlayerAction(customAction);
  };

  const handleAISuggestAction = async () => {
    if (isSuggestingAction || isTurnProcessing || isSummarizing || isGeneratingEvent) return;
    setIsSuggestingAction(true);
    setGlobalLoading(true);
    setGlobalLoadingMessage("AI đang gợi ý hành động...");

    const recentStoryForSuggestion = story
        .filter(part => part.type === 'narration' || part.type === 'choice')
        .slice(-3) 
        .map(part => {
            if (part.type === 'narration') return `[Dẫn truyện]: ${part.content}`;
            if (part.type === 'choice') return `(${characterSetup.name || 'MC'} đã làm/nói: "${part.content}")`;
            return '';
        }).join('\n\n');
    
    let prompt = `Bối cảnh truyện hiện tại:\nChủ đề: ${worldSetup.theme}\nNhân vật chính (MC): ${characterSetup.name}, Mục tiêu: ${characterSetup.goal}\n\n`;
    if (recentStoryForSuggestion) {
        prompt += `Diễn biến gần đây:\n${recentStoryForSuggestion}\n\n`;
    }
    prompt += `Dựa trên tình hình hiện tại, hãy gợi ý MỘT hành động hoặc MỘT câu thoại tiếp theo (ngắn gọn, khoảng 1-2 câu) mà nhân vật chính "${characterSetup.name}" có thể thực hiện hoặc nói. Gợi ý này phải hợp lý, thú vị và có tiềm năng thúc đẩy câu chuyện. Chỉ trả về NỘI DUNG hành động/lời nói đó, không thêm bất kỳ lời dẫn hay giải thích nào khác.`;

    const suggestedAction = await callGeminiApi(prompt, 'text');
    setIsSuggestingAction(false);
    setGlobalLoading(false);

    if (suggestedAction) {
        setCustomAction(suggestedAction.trim());
        displayToast("AI đã gợi ý hành động/lời nói!", "success");
    } else {
        displayToast("AI không thể tạo gợi ý lúc này.", "error");
    }
  };

  const handleSummarizeRecentEvents = async () => {
    if (isSummarizing || isTurnProcessing || isGeneratingEvent || isSuggestingAction) return;
    setIsSummarizing(true);
    setGlobalLoading(true);
    setGlobalLoadingMessage("AI đang tóm tắt diễn biến...");

    const recentEvents = story
        .filter(part => part.type === 'narration' || (part.type === 'choice' && part.character !== 'AI_EVENT_INTERNAL'))
        .slice(-7) 
        .map(part => {
            if (part.type === 'narration') return `[Dẫn truyện]: ${part.content}`;
            if (part.type === 'choice') return `[${characterSetup.name || 'MC'} đã làm/nói]: ${part.content}`;
            return '';
        }).join('\n\n');

    if (!recentEvents.trim()) {
        displayToast("Chưa có đủ diễn biến để tóm tắt.", "info");
        setIsSummarizing(false);
        setGlobalLoading(false);
        return;
    }
    
    const prompt = `Dưới đây là một đoạn trích từ một câu chuyện tương tác. Nhân vật chính là "${characterSetup.name || 'MC'}".
Hãy tóm tắt lại các sự kiện chính trong đoạn trích này một cách ngắn gọn (khoảng 3-5 câu) để người đọc có thể nhanh chóng nắm bắt tình hình.

Đoạn trích:
${recentEvents}

Tóm tắt của bạn:`;

    const summary = await callGeminiApi(prompt, 'text');
    setIsSummarizing(false);
    setGlobalLoading(false);

    if (summary) {
        setSummaryContent(summary);
        setShowSummaryModal(true);
    } else {
        displayToast("AI không thể tạo tóm tắt lúc này.", "error");
    }
  };

  const handleGenerateWorldEvent = async () => {
    if (isGeneratingEvent || isTurnProcessing || isSummarizing || isSuggestingAction) return;
    setIsGeneratingEvent(true);
    setGlobalLoading(true);
    setGlobalLoadingMessage("AI đang tạo sự kiện thế giới...");

    const recentWorldEventsForPrompt = story
        .filter(part => part.type === 'world_event')
        .slice(-5) 
        .map(event => `- ${event.content}`)
        .join('\n');

    let prompt = `Trong một thế giới tiểu thuyết mạng với chủ đề "${worldSetup.theme || 'chưa rõ'}" và bối cảnh "${worldSetup.context || 'chưa rõ'}", hãy tạo ra một sự kiện thế giới ngẫu nhiên, ngắn gọn (1-2 câu).
QUAN TRỌNG: Sự kiện này phải **HOÀN TOÀN MỚI MẺ VÀ ĐỘC ĐÁO**, **KHÔNG ĐƯỢC LẶP LẠI** hoặc tương tự với các sự kiện đã xảy ra trước đó.
Sự kiện này không nhất thiết phải ảnh hưởng trực tiếp đến nhân vật chính "${characterSetup.name || 'MC'}" ngay lập tức, nhưng nó giúp làm cho thế giới có vẻ sống động và đang diễn ra nhiều thứ hơn.
`;

    if (recentWorldEventsForPrompt) {
        prompt += `\n\n**CÁC SỰ KIỆN THẾ GIỚI ĐÃ XẢY RA GẦN ĐÂY (TUYỆT ĐỐI TRÁNH LẶP LẠI Ý TƯỞNG/CHỦ ĐỀ NÀY):**\n${recentWorldEventsForPrompt}\n`;
    }
     prompt += `\nHãy tạo một sự kiện mới hoàn toàn khác biệt:`;
    
    const worldEventText = await callGeminiApi(prompt, 'text');
    
    if (worldEventText) {
        const newWorldEvent = {
            id: generateId(),
            type: 'world_event', 
            content: worldEventText.trim(), 
            timestamp: new Date().toISOString()
        };
        const isDuplicate = story.some(event => event.type === 'world_event' && event.content === newWorldEvent.content);
        if (!isDuplicate) {
            setStory(prevStory => [...prevStory, newWorldEvent]);
            displayToast(`Sự kiện thế giới: ${worldEventText}`, "info", 7000); 
        } else {
            displayToast("AI đã cố gắng tạo sự kiện lặp lại. Thử lại sau.", "warning", 5000);
        }
    } else {
        displayToast("AI không thể tạo sự kiện thế giới lúc này.", "error");
    }
    setIsGeneratingEvent(false);
    setGlobalLoading(false);
  };
  
  return (
    <div className={`p-4 md:p-6 rounded-xl shadow-xl ${componentBgClass} flex flex-col h-[calc(100vh-4rem)] max-h-[900px]`}> 
      <div className="mb-4 flex flex-wrap gap-x-3 gap-y-2 items-center border-b border-gray-300 pb-3"> 
        <h2 className="text-xl sm:text-2xl font-semibold text-indigo-600 mr-auto whitespace-nowrap"> 
          Cuộc Phiêu Lưu Của {characterSetup.name || "Nhân Vật Chính"}
        </h2>
        {nsfwSettings.erotica.enabled || nsfwSettings.violence.enabled || nsfwSettings.darkContent.enabled ? (
          <span className={`text-xs px-2 py-1 rounded-md bg-red-200 text-red-800`}>NSFW</span>
        ) : null}
        <div className="flex flex-wrap gap-x-3 gap-y-2 ml-auto"> 
            <button 
                onClick={() => setShowWorldEventsModal(true)} 
                className={`${secondaryButtonClass} text-sm px-3`}
                disabled={isTurnProcessing || isSummarizing || isGeneratingEvent || isSuggestingAction}
            >
                <ListChecks size={16} className="inline mr-1.5" /> Sự Kiện TG
            </button>
            <button 
                onClick={handleGenerateWorldEvent} 
                className={`${secondaryButtonClass} text-sm px-3`}
                disabled={isGeneratingEvent || isTurnProcessing || isSummarizing || isSuggestingAction}
            >
                <Globe size={16} className="inline mr-1.5" /> ✨ AI Tạo Sự Kiện
            </button>
            <button 
                onClick={handleSummarizeRecentEvents} 
                className={`${secondaryButtonClass} text-sm px-3`}
                disabled={isSummarizing || isTurnProcessing || isGeneratingEvent || isSuggestingAction}
            >
                <FileText size={16} className="inline mr-1.5" /> ✨ AI Tóm Tắt
            </button>
            <button onClick={handleSaveGame} className={`${secondaryButtonClass} text-sm px-3`}><Save size={16} className="inline mr-1.5"/>Lưu Trò Chơi</button>
            <button onClick={() => setActiveModal('codex')} className={`${secondaryButtonClass} text-sm px-3`}><BookOpen size={16} className="inline mr-1.5"/>Bách Khoa</button>
            <button onClick={() => setCurrentPage('home')} className={`${secondaryButtonClass} text-sm px-3`}><LogOut size={16} className="inline mr-1.5"/>Thoát</button>
        </div>
      </div>

      <div 
        ref={storyContainerRef} 
        className={`flex-grow overflow-y-auto mb-4 p-4 rounded-lg border border-gray-300 space-y-1 leading-relaxed scroll-smooth min-h-[260px] transition-colors duration-300 ${storyThemeClasses[generalSettings.storyTheme] || storyThemeClasses['sáng']}`}
      >
        {story
            .filter(item => item.type !== 'codex_update' && item.type !== 'world_event')  
            .map((item) => {
              const isNewlyAdded = lastAddedStoryIds.includes(item.id);
              
              return (
                <div key={item.id} className={`py-1 animate-fadeInUp w-full ${isNewlyAdded ? 'bg-black/5 rounded-md px-2' : ''}`}>
                    {item.type === 'narration' && <NarrationRenderer text={item.content} />}
                    {item.type === 'choice' && <p className="break-words text-sm italic text-gray-500 ml-4 pl-2 border-l-2 border-indigo-400">➡️ {characterSetup.name || 'Bạn'} đã làm/nói: {item.content}</p>}
                </div>
              );
            })}
      </div>

      <div className="flex items-center space-x-2 pt-2">
          <button 
            onClick={handleAISuggestAction} 
            className={`${secondaryButtonClass} p-3`}
            disabled={isSuggestingAction || isTurnProcessing || isSummarizing || isGeneratingEvent}
            title="AI Gợi Ý Hành Động/Lời Nói"
          >
            <Sparkles size={20} />
          </button>
          <input 
            type="text" 
            value={customAction} 
            onChange={(e) => setCustomAction(e.target.value)}
            onKeyPress={(e) => e.key === 'Enter' && !isTurnProcessing && !isSummarizing && !isGeneratingEvent && !isSuggestingAction && handleCustomActionSubmit()}
            placeholder="Nhập hành động hoặc lời nói của bạn..." 
            className={`${inputClass} flex-grow rounded-md p-3`} 
            disabled={isTurnProcessing || isSummarizing || isGeneratingEvent || isSuggestingAction} 
          />
          <button onClick={handleCustomActionSubmit} className={`${primaryButtonClass} px-5 py-3`} disabled={isTurnProcessing || isSummarizing || isGeneratingEvent || isSuggestingAction || !customAction.trim()}>Gửi</button>
        </div>
      {activeModal === 'codex' && <CodexModal onClose={() => setActiveModal(null)} entries={codexEntries} setEntries={setCodexEntries} primaryButtonClass={primaryButtonClass} secondaryButtonClass={secondaryButtonClass} inputClass={inputClass} componentBgClass={componentBgClass} callGeminiApi={callGeminiApi} worldSetup={worldSetup} characterName={characterSetup.name} displayToast={displayToast} setIsLoading={setGlobalLoading} setLoadingMessage={setGlobalLoadingMessage} />}
    </div>
  );
};

const ApiSettingsModal = ({ setCurrentPage, apiKey, setApiKey, useDefaultApiKey, setUseDefaultApiKey, callGeminiApi, displayToast, primaryButtonClass, secondaryButtonClass, inputClass, componentBgClass }) => {
  const [isTestingKey, setIsTestingKey] = useState(false);

  const handleTestKey = async () => {
    setIsTestingKey(true);
    const testPrompt = "Chào bạn, đây là kiểm tra API.";
    
    const keyForTest = useDefaultApiKey ? "" : apiKey;
    
    if (!useDefaultApiKey && !keyForTest) { 
        displayToast("Vui lòng nhập API Key để kiểm tra.", "error");
        setIsTestingKey(false);
        return;
    }
    const response = await callGeminiApi(testPrompt, 'text', null, keyForTest); 
    
    if (response) {
      displayToast(`Key ${useDefaultApiKey ? 'mặc định' : 'tùy chỉnh'} hoạt động!`, "success");
    }
    setIsTestingKey(false);
  };
  const labelClass = "text-gray-700"; 

  return (
    <ModalBase title="Thiết Lập API Gemini" onClose={() => setCurrentPage('home')} primaryButtonClass={primaryButtonClass} componentBgClass={componentBgClass}>
      <div className="space-y-5">
        <div>
          <label className="flex items-center space-x-2.5 mb-2 cursor-pointer">
            <input 
              type="checkbox" 
              checked={useDefaultApiKey} 
              onChange={(e) => setUseDefaultApiKey(e.target.checked)}
              className="form-checkbox h-5 w-5 text-indigo-600 rounded focus:ring-indigo-500"
            />
            <span className={labelClass}>Sử dụng API Gemini Mặc Định của Google</span>
          </label>
          <p className="text-sm text-gray-600">
            Sử dụng API do ứng dụng cung cấp (mô hình Gemini 2.0 Flash).
          </p>
        </div>
        
        {!useDefaultApiKey && (
          <div className="space-y-3 p-4 border border-gray-300 rounded-lg">
            <label htmlFor="apiKeyInput" className={`block mb-1 font-medium ${labelClass}`}>Nhập API Key Gemini của bạn:</label>
            <input 
              id="apiKeyInput"
              type="password" 
              value={apiKey} 
              onChange={(e) => setApiKey(e.target.value)} 
              className={`${inputClass} w-full rounded-md p-2.5`} 
              placeholder="Dán API Key vào đây"
            />
             <p className="text-xs text-gray-500">
                Lưu ý: API Key của bạn sẽ chỉ được sử dụng trong phiên này và không được lưu trữ.
            </p>
          </div>
        )}
         <div className="flex items-center space-x-3 pt-2">
            <button onClick={handleTestKey} className={`${secondaryButtonClass}`} disabled={isTestingKey || (!useDefaultApiKey && apiKey.trim() === '')}>
                {isTestingKey ? <LoadingSpinner inline={true} size="sm"/> : `Kiểm Tra Key ${useDefaultApiKey ? 'Mặc Định' : 'Tùy Chỉnh'}`}
            </button>
            {!useDefaultApiKey && <a 
                href="https://aistudio.google.com/app/apikey" 
                target="_blank" 
                rel="noopener noreferrer" 
                className="text-sm text-indigo-600 hover:text-indigo-500 underline"
            >
                Lấy API Key ở đâu?
            </a>}
        </div>
        <button onClick={() => setCurrentPage('home')} className={`${primaryButtonClass} w-full mt-3`}>
            Xác Nhận và Đóng
        </button>
      </div>
    </ModalBase>
  );
};

const NsfwSettingsModal = ({ setCurrentPage, nsfwSettings, setNsfwSettings, showNsfwWarning, setShowNsfwWarning, displayToast, primaryButtonClass, secondaryButtonClass, componentBgClass }) => {
  const handleToggle = (category, field, value) => {
    setNsfwSettings(prev => ({
      ...prev,
      [category]: { ...prev[category], [field]: value }
    }));
  };

  const levels = ["Trung bình", "Cao", "Cực đoan"];
  const labelClass = "text-gray-800"; 
  const textClass = "text-gray-700"; 

  if (showNsfwWarning) {
    return (
      <ModalBase title="Cảnh Báo Nội Dung" onClose={() => { setShowNsfwWarning(false); setCurrentPage('home');}} primaryButtonClass={primaryButtonClass} componentBgClass={componentBgClass}>
        <div className="space-y-4 text-center">
          <AlertTriangle size={48} className="mx-auto text-yellow-500" />
          <p className={`text-lg ${labelClass}`}>Nội dung bạn sắp tùy chỉnh có thể không phù hợp với mọi lứa tuổi hoặc có thể chứa các yếu tố nhạy cảm.</p>
          <p className={textClass}>Bạn có chắc chắn muốn tiếp tục?</p>
          <div className="flex justify-center space-x-4 pt-4">
            <button onClick={() => { setShowNsfwWarning(false); setCurrentPage('home'); }} className={secondaryButtonClass}>Hủy</button>
            <button onClick={() => setShowNsfwWarning(false)} className={primaryButtonClass}>Đồng ý, Tiếp Tục</button>
          </div>
        </div>
      </ModalBase>
    );
  }

  return (
    <ModalBase title="Chế Độ Nội Dung Nhạy Cảm (NSFW)" onClose={() => setCurrentPage('home')} primaryButtonClass={primaryButtonClass} componentBgClass={componentBgClass}>
      <div className="space-y-6">
        {Object.entries(nsfwSettings).map(([categoryKey, settings]) => {
          let categoryName = '';
          if (categoryKey === 'erotica') categoryName = 'Khiêu dâm';
          else if (categoryKey === 'violence') categoryName = 'Bạo lực';
          else if (categoryKey === 'darkContent') categoryName = 'Nội dung đen tối';
          
          return (
            <div key={categoryKey} className="p-3.5 border border-gray-300 rounded-lg">
              <label className="flex items-center space-x-3 mb-2 cursor-pointer">
                <input 
                  type="checkbox" 
                  checked={settings.enabled} 
                  onChange={(e) => handleToggle(categoryKey, 'enabled', e.target.checked)}
                  className="form-checkbox h-5 w-5 text-indigo-600 rounded focus:ring-indigo-500" 
                />
                <span className={`font-medium text-lg ${labelClass}`}>{categoryName}</span>
              </label>
              {settings.enabled && (
                <div className={`pl-8 space-y-1.5 animate-fadeIn ${textClass}`}>
                  <p className="text-sm mb-1">Mức độ:</p>
                  {levels.map(level => (
                    <label key={level} className="flex items-center space-x-2 cursor-pointer">
                      <input 
                        type="radio" 
                        name={`${categoryKey}Level`} 
                        value={level} 
                        checked={settings.level === level}
                        onChange={(e) => handleToggle(categoryKey, 'level', e.target.value)}
                        className="form-radio h-4 w-4 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span>{level}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        <p className="text-sm italic text-gray-600">
          Lưu ý quan trọng: Việc bật các tùy chọn này cho phép AI tạo ra nội dung liên quan KHI PHÙ HỢP với diễn biến truyện. AI sẽ không cố tình lái truyện theo hướng NSFW một cách gượng ép.
        </p>
        <button 
            onClick={() => { displayToast("Cài đặt NSFW đã được áp dụng cho phiên này.", "success"); setCurrentPage('home');}} 
            className={`${primaryButtonClass} w-full`}
        >
            Áp Dụng Cài Đặt NSFW
        </button>
      </div>
    </ModalBase>
  );
};

const GeneralSettingsModal = ({ setCurrentPage, generalSettings, setGeneralSettings, displayToast, primaryButtonClass, secondaryButtonClass, inputClass, componentBgClass }) => {
  const handleSettingChange = (field, value) => {
    setGeneralSettings(prev => ({ ...prev, [field]: value }));
  };

  const fontSizes = ["14px", "15px", "16px", "17px", "18px"]; 
  const languages = ["Tiếng Việt"]; 
  const storyThemes = ["sáng", "tối", "giấy vàng"];
  const labelClass = "text-gray-700"; 

  return (
    <ModalBase title="Cài Đặt Chung" onClose={() => setCurrentPage('home')} primaryButtonClass={primaryButtonClass} componentBgClass={componentBgClass}>
      <div className="space-y-5">
        <div>
          <label className={`block mb-1.5 font-medium ${labelClass}`}>Ngôn ngữ:</label>
          <select 
            value={generalSettings.language} 
            onChange={(e) => handleSettingChange('language', e.target.value)}
            className={`${inputClass} w-full rounded-md p-2.5`}
          >
            {languages.map(lang => <option key={lang} value={lang}>{lang}</option>)}
          </select>
        </div>
        <div>
          <label className={`block mb-1.5 font-medium ${labelClass}`}>Kích thước font chữ mặc định:</label>
          <select 
            value={generalSettings.defaultFontSize} 
            onChange={(e) => handleSettingChange('defaultFontSize', e.target.value)}
            className={`${inputClass} w-full rounded-md p-2.5`}
          >
            {fontSizes.map(size => <option key={size} value={size}>{size}</option>)}
          </select>
        </div>
        <div>
          <label className={`block mb-1.5 font-medium ${labelClass}`}><Palette size={16} className="inline mr-2"/>Giao diện đọc truyện:</label>
          <div className="flex gap-2 flex-wrap">
             {storyThemes.map(theme => (
                <button 
                    key={theme}
                    onClick={() => handleSettingChange('storyTheme', theme)}
                    className={`px-4 py-2 text-sm rounded-md border-2 transition-all ${generalSettings.storyTheme === theme ? 'border-indigo-500 ring-2 ring-indigo-300' : 'border-gray-300'}`}
                >
                    {theme === 'sáng' && 'Sáng'}
                    {theme === 'tối' && 'Tối'}
                    {theme === 'giấy vàng' && 'Giấy Vàng'}
                </button>
             ))}
          </div>
        </div>
        <button 
            onClick={() => { displayToast("Cài đặt chung đã được áp dụng.", "success"); setCurrentPage('home');}} 
            className={`${primaryButtonClass} w-full`}
        >
            Áp Dụng Cài Đặt
        </button>
      </div>
    </ModalBase>
  );
};

const TutorialModal = ({ setCurrentPage, primaryButtonClass, componentBgClass }) => {
  return (
    <ModalBase title="Hướng Dẫn Sử Dụng" onClose={() => setCurrentPage('home')} primaryButtonClass={primaryButtonClass} componentBgClass={componentBgClass}>
      <div className="space-y-3.5 text-sm md:text-base max-h-[60vh] overflow-y-auto pr-2 text-gray-700">
        <p>Chào mừng bạn đến với <strong>Nhập Vai A.I Simulator</strong>!</p>
        <p><strong>1. Bắt đầu:</strong> Nhấn "Bắt Đầu Khởi Tạo Mới" từ trang chủ, hoặc "Tải Lưu Trữ" nếu bạn có tệp save game.</p>
        <p><strong>2. Thiết lập thế giới & Nhân vật (Khi tạo mới):</strong> Điền thông tin hoặc để AI gợi ý. Càng chi tiết, câu chuyện càng phong phú.</p>
        <p><strong>3. Bắt đầu phiêu lưu:</strong> Nhấn "Khởi Tạo Cuộc Phiêu Lưu". AI sẽ tạo mở đầu.</p>
        <p><strong>4. Trong game:</strong>
          <ul className="list-disc list-inside pl-4 space-y-1">
            <li>Đọc diễn biến truyện.</li>
            <li>Nhập hành động hoặc lời nói của bạn vào ô văn bản và nhấn "Gửi". Bạn cũng có thể nhấn nút ✨ bên cạnh ô nhập liệu để AI gợi ý.</li>
            <li>Sử dụng Menu (Bách Khoa, Lưu Trò Chơi, AI Tóm Tắt, Sự Kiện TG, AI Tạo Sự Kiện) để quản lý.</li> 
          </ul>
        </p>
        <p><strong>5. Lưu & Tải:</strong>
          <ul className="list-disc list-inside pl-4 space-y-1">
            <li><strong>Lưu Trò Chơi:</strong> Trong màn hình game, nhấn nút "Lưu Trò Chơi" để tải tệp save về máy.</li>
            <li><strong>Tải Lưu Trữ:</strong> Từ trang chủ, nhấn nút "Tải Lưu Trữ" và chọn tệp save đã tải trước đó.</li>
          </ul>
        </p>
         <p><strong>6. Tính năng AI ✨:</strong>
          <ul className="list-disc list-inside pl-4 space-y-1">
            <li><strong>AI Phân Tích Thiết Lập:</strong> Nhận phản hồi và gợi ý để cải thiện thế giới/nhân vật của bạn trước khi bắt đầu.</li>
            <li><strong>AI Gợi Ý Toàn Bộ Nhân Vật:</strong> Tạo nhanh một nhân vật hoàn chỉnh.</li>
            <li><strong>AI Tạo Prompt Nâng Cao:</strong> Giúp bạn tạo mô tả sâu sắc hơn cho thế giới.</li>
            <li><strong>AI Mô Tả Đặc Điểm:</strong> Tạo mô tả hấp dẫn cho kỹ năng/thiên phú của nhân vật.</li>
            <li><strong>AI Gợi Ý Hành Động/Lời Nói:</strong> Trong game, nhận gợi ý cho hành động tiếp theo của bạn.</li>
            <li><strong>AI Tóm Tắt:</strong> Giúp bạn nắm bắt nhanh diễn biến truyện gần đây.</li>
            <li><strong>AI Tạo Sự Kiện:</strong> Thêm các sự kiện ngẫu nhiên, đa dạng và không lặp lại vào thế giới truyện (ảnh hưởng đến cốt truyện).</li>
            <li><strong>AI Làm Giàu Thông Tin (Bách Khoa):</strong> Cung cấp thêm chi tiết cho các mục trong Bách Khoa.</li>
          </ul>
        </p>
        <p>Chúc bạn có những trải nghiệm thú vị!</p>
      </div>
    </ModalBase>
  );
};

const CodexModal = ({ onClose, entries, setEntries, primaryButtonClass, secondaryButtonClass, inputClass, componentBgClass, callGeminiApi, worldSetup, characterName, displayToast, setIsLoading, setLoadingMessage }) => { 
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState('Tất cả');
  const [selectedEntry, setSelectedEntry] = useState(null);
  const [isUpdatingEntry, setIsUpdatingEntry] = useState(false); 

  const types = ['Tất cả', ...new Set(entries.map(e => e.type).filter(Boolean))];
  
  const filteredEntries = entries
    .filter(e => e.name && (filterType === 'Tất cả' || e.type === filterType))
    .filter(e => e.name.toLowerCase().includes(searchTerm.toLowerCase()));

  const markAsRead = (id) => {
    setEntries(prev => prev.map(e => e.id === id ? {...e, read: true} : e));
    if (selectedEntry && selectedEntry.id === id) {
      setSelectedEntry(prev => ({...prev, read: true}));
    }
  };
  
  const enrichEntryDescription = async (entryToEnrich) => {
    if (!entryToEnrich || isUpdatingEntry) return;
    setGlobalLoading(true); 
    setLoadingMessage(`AI đang làm giàu thông tin cho "${entryToEnrich.name}"...`); 
    setIsUpdatingEntry(true); 

    const prompt = `Nhân vật chính ${characterName} đang tìm hiểu về mục "${entryToEnrich.name}" (Loại: ${entryToEnrich.type}) trong Bách Khoa Toàn Thư. Thế giới có chủ đề "${worldSetup.theme}" và bối cảnh "${worldSetup.context}".
Mô tả hiện tại: "${entryToEnrich.description || 'Chưa có nhiều thông tin.'}"
Hãy cung cấp một mô tả chi tiết và sâu sắc hơn về "${entryToEnrich.name}", bao gồm lịch sử (nếu có), đặc điểm nổi bật, vai trò trong thế giới, truyền thuyết liên quan, hoặc những kiến thức ẩn giấu mà nhân vật chính có thể chưa biết. Giữ văn phong phù hợp với truyện.`;
    
    const schema = { type: "OBJECT", properties: { detailedDescription: { type: "STRING" } }, required: ["detailedDescription"] };
    const aiResponse = await callGeminiApi(prompt, 'json', schema);

    if (aiResponse && aiResponse.detailedDescription) {
      setEntries(prevEntries => prevEntries.map(e => 
        e.id === entryToEnrich.id ? { ...e, description: aiResponse.detailedDescription, read: true } : e
      ));
      if (selectedEntry && selectedEntry.id === entryToEnrich.id) {
        setSelectedEntry(prev => ({ ...prev, description: aiResponse.detailedDescription, read: true }));
      }
      displayToast(`Đã cập nhật thông tin cho "${entryToEnrich.name}"!`, "success");
    } else {
      displayToast(`Không thể lấy thêm thông tin cho "${entryToEnrich.name}" lúc này.`, "error");
    }
    setIsUpdatingEntry(false);
    setGlobalLoading(false); 
  };

  const textClass = "text-gray-800"; 
  const mutedTextClass = "text-gray-600";
  const listItemHoverClass = "hover:bg-gray-100 text-gray-800";
  const listItemSelectedClass = "bg-indigo-500 text-white";


  return (
    <ModalBase title="Bách Khoa Toàn Thư (Codex)" onClose={onClose} primaryButtonClass={primaryButtonClass} componentBgClass={componentBgClass} widthClass="max-w-3xl h-[80vh] flex flex-col">
      <div className="flex flex-col sm:flex-row gap-2 mb-3">
        <input 
          type="text" 
          placeholder="Tìm kiếm..." 
          value={searchTerm} 
          onChange={(e) => setSearchTerm(e.target.value)}
          className={`${inputClass} p-2.5 rounded-md flex-grow`}
        />
        <select value={filterType} onChange={(e) => setFilterType(e.target.value)} className={`${inputClass} p-2.5 rounded-md`}>
          {types.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>
      <div className="flex-grow grid grid-cols-1 md:grid-cols-3 gap-3 overflow-hidden">
        <div className="md:col-span-1 overflow-y-auto border border-gray-300 rounded-md p-2 space-y-1.5">
          {filteredEntries.length === 0 && <p className={`text-sm ${mutedTextClass} p-2`}>Không có mục nào.</p>}
          {filteredEntries.map(entry => (
            <button 
              key={entry.id} 
              onClick={() => {setSelectedEntry(entry); if(!entry.read) markAsRead(entry.id);}}
              className={`w-full text-left p-2.5 rounded-md text-sm transition-colors ${selectedEntry?.id === entry.id ? listItemSelectedClass : listItemHoverClass} ${!entry.read ? 'font-semibold' : ''}`}
            >
              {entry.name} {!entry.read && <span className="text-xs text-red-500 ml-1">(Mới)</span>}
              <span className={`block text-xs ${mutedTextClass}`}>{entry.type}</span>
            </button>
          ))}
        </div>
        <div className="md:col-span-2 overflow-y-auto border border-gray-300 rounded-md p-4">
          {selectedEntry ? (
            <div className={`space-y-3 ${textClass}`}> 
              <div className="flex justify-between items-center">
                <h3 className="text-xl font-semibold">{selectedEntry.name} {!selectedEntry.read && <span className="text-xs text-red-500">(Mới)</span>}</h3>
                <button 
                    onClick={() => enrichEntryDescription(selectedEntry)} 
                    className={`${secondaryButtonClass} text-xs px-2.5 py-1.5`}
                    disabled={isUpdatingEntry}
                >
                   <Sparkles size={12} className="inline mr-1" /> {isUpdatingEntry ? <LoadingSpinner inline={true} size="sm"/> : "AI Làm Giàu Thông Tin"}
                </button>
              </div>
              <p className={`text-sm ${mutedTextClass}`}>Loại: {selectedEntry.type}</p>
              <p className="whitespace-pre-wrap break-words text-sm md:text-base leading-relaxed">{selectedEntry.description || "Chưa có mô tả."}</p>
            </div>
          ) : (
            <p className={`text-center ${mutedTextClass} pt-10`}>Chọn một mục để xem chi tiết.</p>
          )}
        </div>
      </div>
    </ModalBase>
  );
};

const SummaryModal = ({ content, onClose, primaryButtonClass, componentBgClass }) => (
    <ModalBase title="✨ Tóm Tắt Diễn Biến Gần Đây" onClose={onClose} primaryButtonClass={primaryButtonClass} componentBgClass={componentBgClass} widthClass="max-w-xl">
        <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-2">
            <p className="whitespace-pre-wrap text-gray-700 leading-relaxed">{content || "Không có gì để tóm tắt."}</p>
        </div>
        <div className="mt-6 flex justify-end">
            <button onClick={onClose} className={primaryButtonClass}>
                Đóng
            </button>
        </div>
    </ModalBase>
);

const WorldEventsModal = ({ story, onClose, primaryButtonClass, componentBgClass }) => {
    const worldEvents = story.filter(item => item.type === 'world_event').sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp)); 

    return (
        <ModalBase title="Sự Kiện Thế Giới Đã Xảy Ra" onClose={onClose} primaryButtonClass={primaryButtonClass} componentBgClass={componentBgClass} widthClass="max-w-xl">
            <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-2">
                {worldEvents.length === 0 && <p className="text-gray-600">Chưa có sự kiện thế giới nào được ghi nhận.</p>}
                {worldEvents.map(event => (
                    <div key={event.id} className="p-3 border-b border-gray-200 last:border-b-0">
                        <p className="text-sm text-gray-500 mb-1">{new Date(event.timestamp).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>
                        <p className="text-gray-700 whitespace-pre-wrap">{event.content}</p>
                    </div>
                ))}
            </div>
            <div className="mt-6 flex justify-end">
                <button onClick={onClose} className={primaryButtonClass}>
                    Đóng
                </button>
            </div>
        </ModalBase>
    );
};

const AnalysisFeedbackModal = ({ content, onClose, primaryButtonClass, componentBgClass }) => (
    <ModalBase title="✨ Phân Tích Thiết Lập Từ AI" onClose={onClose} primaryButtonClass={primaryButtonClass} componentBgClass={componentBgClass} widthClass="max-w-xl">
        <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-2">
            <p className="whitespace-pre-wrap text-gray-700 leading-relaxed">{content || "Không có phân tích nào."}</p>
        </div>
        <div className="mt-6 flex justify-end">
            <button onClick={onClose} className={primaryButtonClass}>
                Đóng
            </button>
        </div>
    </ModalBase>
);


const ModalBase = ({ title, children, onClose, primaryButtonClass, componentBgClass, widthClass = "max-w-lg" }) => (
  <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex justify-center items-center z-50 p-4 animate-fadeIn"> 
    <div className={`${componentBgClass} ${widthClass} w-full rounded-xl shadow-2xl flex flex-col max-h-[90vh]`}>
      <div className="flex justify-between items-center p-4 md:p-5 border-b border-gray-300">
        <h3 className="text-xl md:text-2xl font-semibold text-indigo-600">{title}</h3>
        <button onClick={onClose} className={`p-1.5 rounded-full transition-colors text-gray-500 hover:bg-gray-200`}>
          <X size={24} />
        </button>
      </div>
      <div className="p-4 md:p-6 overflow-y-auto flex-grow">
        {children}
      </div>
    </div>
  </div>
);

const LoadingSpinner = ({ message = "Đang tải...", inline = false, size = "md" }) => {
  const spinnerSize = size === "sm" ? "w-4 h-4 border-2" : "w-10 h-10 border-4"; 
  const textSize = size === "sm" ? "text-xs" : "text-lg";
  const messageColor = inline ? 'text-current' : 'text-white';


  if (inline) {
    return (
      <div className="inline-flex items-center justify-center">
        <div className={`${spinnerSize} border-indigo-500 border-t-transparent rounded-full animate-spin`}></div>
        {message && size !== "sm" && <span className={`ml-2 ${textSize} ${messageColor}`}>{message}</span>}
      </div>
    );
  }
  return (
    <div className="fixed inset-0 bg-black bg-opacity-60 flex flex-col justify-center items-center z-[100]">
      <div className={`${spinnerSize} border-indigo-500 border-t-transparent rounded-full animate-spin`}></div>
      {message && <p className={`mt-3 ${textSize} ${messageColor}`}>{message}</p>}
    </div>
  );
};

const Toast = ({ message, type, onClose }) => {
  const bgColor = type === 'success' ? 'bg-green-600' : type === 'error' ? 'bg-red-600' : type === 'warning' ? 'bg-yellow-500 text-black' : 'bg-blue-600';
  const iconColor = type === 'warning' ? 'text-black' : 'text-white';
  return (
    <div className={`fixed top-6 right-6 ${bgColor} ${iconColor} px-5 py-3.5 rounded-lg shadow-xl flex items-center z-[150] animate-slideInRight max-w-sm sm:max-w-md`}>
      {type === 'success' && <CheckCircle size={22} className="mr-2.5"/>}
      {type === 'error' && <AlertTriangle size={22} className="mr-2.5"/>}
      {type === 'warning' && <AlertTriangle size={22} className="mr-2.5"/>}
      {type !== 'success' && type !== 'error' && type !== 'warning' && <MessageSquare size={22} className="mr-2.5"/>}
      <span className="flex-1 text-sm sm:text-base break-words">{message}</span>
      <button onClick={onClose} className="ml-4 -mr-1 text-xl font-semibold opacity-80 hover:opacity-100">&times;</button>
    </div>
  );
};

export default App;
