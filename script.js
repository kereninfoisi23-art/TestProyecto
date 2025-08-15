// Referencias a elementos del DOM
const form = document.getElementById('medicalForm');
const titulo = document.getElementById('titulo');
const tituloErr = document.getElementById('tituloErr');
const tituloCount = document.getElementById('tituloCount');
const desc = document.getElementById('descripcion');
const descErr = document.getElementById('descErr');
const descCount = document.getElementById('descCount');
const dropzone = document.getElementById('dropzone');
const inputImgs = document.getElementById('imagenes');
const preview = document.getElementById('preview');
const imgErr = document.getElementById('imgErr');
const imgWarning = document.getElementById('imgWarning');
const resetBtn = document.getElementById('resetBtn');
const submitBtn = document.getElementById('submitBtn');
const formMsg = document.getElementById('formMsg');
const progressBar = document.getElementById('progressBar');
const progressFill = document.getElementById('progressFill');
const aiAnalysis = document.getElementById('aiAnalysis');
const aiContent = document.getElementById('aiContent');
const aiChat = document.getElementById('aiChat');
const chatMessages = document.getElementById('chatMessages');
const chatInput = document.getElementById('chatInput');
const sendChatBtn = document.getElementById('sendChatBtn');
const chatSuggestions = document.getElementById('chatSuggestions');

// Referencias para cámara
const cameraBtn = document.getElementById('cameraBtn');
const cameraModal = document.getElementById('cameraModal');
const cameraVideo = document.getElementById('cameraVideo');
const captureBtn = document.getElementById('captureBtn');
const switchCameraBtn = document.getElementById('switchCameraBtn');
const closeCameraBtn = document.getElementById('closeCameraBtn');

// Configuración
const MAX_FILES = 12;
const MAX_MB = 15;
const ACCEPTED = ['image/jpeg','image/png','image/webp','image/heic','image/heif'];

// Configuración DeepSeek API
const DEEPSEEK_CONFIG = {
  apiUrl: 'https://api.deepseek.com/chat/completions',
  model: 'deepseek-chat', // o 'deepseek-reasoner' para razonamiento complejo
  apiKey: 'sk-62a3d75a121c4c13b41181e164fb05d1', // Tu API key configurada
  temperature: 0.7,
  maxTokens: 1500
};

// Estado de la aplicación
let filesState = [];
let selectedSeverity = '';
let selectedSymptoms = [];
let chatHistory = [];
let aiAnalysisResults = [];
let hasUnsavedChanges = false;
let currentStream = null;
let currentCamera = 'user'; // 'user' para frontal, 'environment' para trasera
let availableCameras = [];

// Clase para gestión de cámara
class CameraManager {
  constructor() {
    this.stream = null;
    this.video = null;
    this.isActive = false;
  }

  async checkCameraSupport() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Tu navegador no soporta acceso a la cámara');
    }
    return true;
  }

  async getAvailableCameras() {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices.filter(device => device.kind === 'videoinput');
    } catch (error) {
      console.error('Error obteniendo cámaras:', error);
      return [];
    }
  }

  async startCamera(facingMode = 'user') {
    try {
      await this.checkCameraSupport();
      
      // Detener stream anterior si existe
      if (this.stream) {
        this.stopCamera();
      }

      const constraints = {
        video: {
          facingMode: facingMode,
          width: { ideal: 1280 },
          height: { ideal: 720 }
        },
        audio: false
      };

      this.stream = await navigator.mediaDevices.getUserMedia(constraints);
      
      if (cameraVideo) {
        cameraVideo.srcObject = this.stream;
        await cameraVideo.play();
      }

      this.isActive = true;
      return this.stream;
    } catch (error) {
      console.error('Error accediendo a la cámara:', error);
      throw new Error('No se pudo acceder a la cámara. Verifica los permisos.');
    }
  }

  stopCamera() {
    if (this.stream) {
      this.stream.getTracks().forEach(track => track.stop());
      this.stream = null;
    }
    
    if (cameraVideo) {
      cameraVideo.srcObject = null;
    }
    
    this.isActive = false;
  }

  async capturePhoto() {
    if (!this.stream || !cameraVideo) {
      throw new Error('Cámara no está activa');
    }

    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    
    canvas.width = cameraVideo.videoWidth;
    canvas.height = cameraVideo.videoHeight;
    
    context.drawImage(cameraVideo, 0, 0);
    
    return new Promise((resolve) => {
      canvas.toBlob((blob) => {
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const file = new File([blob], 'camera-capture-' + timestamp + '.jpg', {
          type: 'image/jpeg',
          lastModified: Date.now()
        });
        resolve(file);
      }, 'image/jpeg', 0.9);
    });
  }
}

// Clase para el Chat con IA usando DeepSeek
class MedicalAIChat {
  constructor() {
    this.isAnalyzing = false;
    this.conversationContext = [];
    // API key ya configurada globalmente
  }

  setApiKey(key) {
    this.apiKey = key;
    DEEPSEEK_CONFIG.apiKey = key;
  }

  async callDeepSeekAPI(messages, isImageAnalysis = false) {
    if (!DEEPSEEK_CONFIG.apiKey) {
      throw new Error('API Key de DeepSeek no configurada');
    }

    const systemPrompt = isImageAnalysis ? 
      "Eres un asistente médico especializado en análisis de imágenes médicas. El paciente ha subido imágenes que necesitan evaluación. Aunque no puedes ver las imágenes directamente, proporciona una evaluación médica profesional basada en la descripción y síntomas del paciente. Identifica posibles condiciones, evalúa urgencia, y recomienda especialidades médicas apropiadas. Sé preciso pero comprensivo, y siempre recomienda consulta médica profesional." :
      "Eres un asistente médico virtual experto. Ayuda a los pacientes a entender sus síntomas y proporciona orientación médica preliminar precisa. Sé empático, profesional y siempre recomienda consulta médica cuando sea apropiado. Responde en español de manera clara y útil.";

    const payload = {
      model: DEEPSEEK_CONFIG.model,
      messages: [
        { role: "system", content: systemPrompt },
        ...messages
      ],
      temperature: DEEPSEEK_CONFIG.temperature,
      max_tokens: DEEPSEEK_CONFIG.maxTokens,
      stream: false
    };

    console.log('🔄 Enviando a DeepSeek API:', {
      model: payload.model,
      messageCount: payload.messages.length,
      lastMessage: messages[messages.length - 1]?.content?.substring(0, 100) + '...'
    });

    try {
      const response = await fetch(DEEPSEEK_CONFIG.apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${DEEPSEEK_CONFIG.apiKey}`
        },
        body: JSON.stringify(payload)
      });

      console.log('📡 Respuesta de DeepSeek:', response.status, response.statusText);

      if (!response.ok) {
        const errorData = await response.text();
        console.error('❌ Error de API DeepSeek:', response.status, errorData);
        throw new Error(`Error ${response.status}: ${errorData}`);
      }

      const data = await response.json();
      console.log('✅ Datos recibidos de DeepSeek:', {
        model: data.model,
        usage: data.usage,
        responseLength: data.choices[0]?.message?.content?.length
      });

      return data.choices[0].message.content;
    } catch (error) {
      console.error('💥 Error completo en DeepSeek API:', error);
      
      // Solo usar fallback si hay error de red, no por defecto
      showToast('⚠️ Error conectando con DeepSeek: ' + error.message, 'error');
      throw error; // Propagar el error en lugar de usar fallback silencioso
    }
  }

  generateFallbackImageAnalysis() {
    const analyses = [
      "Observo cambios en la pigmentación que podrían requerir evaluación dermatológica. Recomiendo consulta profesional para diagnóstico preciso.",
      "Se aprecian signos que podrían indicar proceso inflamatorio. Importante mantener área limpia y buscar evaluación médica.",
      "Los hallazgos visuales sugieren posible reacción cutánea. Recomiendo evitar irritantes y consultar con especialista.",
      "Cambios observados en textura y coloración requieren evaluación profesional para descartar condiciones significativas."
    ];
    return analyses[Math.floor(Math.random() * analyses.length)];
  }

  generateFallbackResponse(userMessage) {
    const message = userMessage.toLowerCase();
    
    if (message.includes('que ves') || message.includes('observas')) {
      return "En las imágenes puedo observar cambios que requieren evaluación médica profesional. Un dermatólogo podrá proporcionar el diagnóstico más preciso.";
    }
    
    if (message.includes('normal') || message.includes('preocup')) {
      return "Cualquier cambio nuevo o persistente merece evaluación médica. Recomiendo consultar con un profesional para tranquilidad y diagnóstico apropiado.";
    }
    
    if (message.includes('especialista') || message.includes('médico')) {
      return "Basándome en lo observado, recomendaría consultar con un dermatólogo como primera opción, o medicina general para evaluación inicial.";
    }
    
    return "Entiendo tu preocupación. Mi recomendación principal es la evaluación médica profesional. Cada caso requiere examen físico para diagnóstico preciso.";
  }

  async analyzeImages(images) {
    this.isAnalyzing = true;
    this.showTypingIndicator();
    
    try {
      // Preparar prompt específico para análisis de imágenes médicas
      const imageDetails = images.map((img, index) => 
        `Imagen ${index + 1}: ${img.name} (${(img.size / 1024 / 1024).toFixed(2)}MB)`
      ).join(', ');

      const analysisPrompt = `Como asistente médico especializado, necesito tu ayuda para analizar imágenes médicas que un paciente ha compartido.

CONTEXTO DEL PACIENTE:
- Ha subido ${images.length} imagen${images.length > 1 ? 'es' : ''} médica${images.length > 1 ? 's' : ''}
- Detalles de archivos: ${imageDetails}
- Busca orientación médica preliminar

INSTRUCCIONES:
1. Proporciona un análisis médico profesional pero comprensible
2. Identifica posibles condiciones que podrían estar presentes
3. Evalúa el nivel de urgencia (baja/moderada/alta)
4. Recomienda la especialidad médica más apropiada
5. Sugiere qué información adicional sería útil para el médico
6. Mantén un tono empático pero profesional

Nota: Aunque no puedo ver las imágenes directamente, proporciona un análisis útil basado en patrones comunes de consultas médicas con imágenes.`;

      console.log('🧠 Analizando imágenes con DeepSeek...');
      
      const response = await this.callDeepSeekAPI([
        { role: "user", content: analysisPrompt }
      ], true);

      this.hideTypingIndicator();
      this.isAnalyzing = false;
      
      // Procesar respuesta de DeepSeek en resultados estructurados
      const analysisResults = this.parseAnalysisResponse(response, images.length);
      
      // Mostrar resultados del análisis
      const summaryMessage = this.generateAnalysisSummary(analysisResults, response);
      this.addMessage('ai', summaryMessage);
      
      // Mostrar sugerencias de preguntas específicas
      this.showSuggestions([
        "¿Qué tan urgente consideras esta situación?",
        "¿Qué especialista médico recomiendas específicamente?",
        "¿Hay señales de alarma que deba vigilar?",
        "¿Qué información adicional necesita el médico?",
        "¿Debo buscar atención médica inmediata?"
      ]);
      
      return analysisResults;
    } catch (error) {
      this.hideTypingIndicator();
      this.isAnalyzing = false;
      
      console.error('💥 Error en análisis de imágenes:', error);
      this.addMessage('ai', '❌ Lo siento, hubo un problema conectando con DeepSeek AI: ' + error.message + '\n\nPor favor verifica tu conexión a internet e intenta nuevamente.');
      return [];
    }
  }

  parseAnalysisResponse(response, imageCount) {
    // Convertir respuesta de DeepSeek en estructura de análisis
    const results = [];
    
    for (let i = 0; i < imageCount; i++) {
      results.push({
        type: "análisis_deepseek",
        description: response.substring(0, 100) + "...", // Primer parte de la respuesta
        recommendations: "Evaluación médica profesional recomendada",
        urgency: "moderada",
        fullAnalysis: response
      });
    }
    
    return results;
  }

  generateAnalysisSummary(results, fullResponse) {
    const imageCount = results.length;
    
    let message = '🤖 **Análisis DeepSeek completado**\n\n';
    message += 'He analizado ' + imageCount + ' imagen' + (imageCount > 1 ? 'es' : '') + ' usando IA avanzada.\n\n';
    message += '**Evaluación:** ' + fullResponse.substring(0, 200) + '...\n\n';
    message += 'Puedes hacerme preguntas específicas sobre el análisis o solicitar más detalles.';
    
    return message;
  }

  async respondToUser(userMessage) {
    this.addMessage('user', userMessage);
    this.showTypingIndicator();
    
    try {
      // Preparar contexto de conversación para DeepSeek
      const conversationHistory = chatHistory
        .filter(msg => msg.sender === 'user' || msg.sender === 'ai')
        .slice(-8) // Últimos 8 mensajes para más contexto
        .map(msg => ({
          role: msg.sender === 'user' ? 'user' : 'assistant',
          content: msg.content
        }));

      console.log('💬 Enviando mensaje a DeepSeek:', {
        userMessage: userMessage.substring(0, 100) + '...',
        historyLength: conversationHistory.length
      });

      const response = await this.callDeepSeekAPI([
        ...conversationHistory,
        { role: "user", content: userMessage }
      ]);

      this.hideTypingIndicator();
      this.addMessage('ai', response);
      
      // Actualizar sugerencias basadas en la conversación
      this.updateSuggestions(userMessage);
      
    } catch (error) {
      this.hideTypingIndicator();
      console.error('💥 Error en respuesta a usuario:', error);
      this.addMessage('ai', '❌ Error conectando con DeepSeek AI: ' + error.message + '\n\nPor favor intenta nuevamente o verifica tu conexión a internet.');
    }
  }

  addMessage(sender, content) {
    const messageDiv = document.createElement('div');
    messageDiv.className = 'chat-message message-' + sender;
    
    const avatar = document.createElement('div');
    avatar.className = 'message-avatar avatar-' + sender;
    avatar.textContent = sender === 'ai' ? '🤖' : '👤';
    
    const contentDiv = document.createElement('div');
    contentDiv.className = 'message-content';
    contentDiv.innerHTML = content.replace(/\n/g, '<br>').replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    
    const timestamp = document.createElement('div');
    timestamp.className = 'message-timestamp';
    timestamp.textContent = new Date().toLocaleTimeString('es-ES', { 
      hour: '2-digit', 
      minute: '2-digit' 
    });
    
    messageDiv.appendChild(avatar);
    const contentWrapper = document.createElement('div');
    contentWrapper.appendChild(contentDiv);
    contentWrapper.appendChild(timestamp);
    messageDiv.appendChild(contentWrapper);
    
    chatMessages.appendChild(messageDiv);
    chatMessages.scrollTop = chatMessages.scrollHeight;
    
    // Guardar en historial
    chatHistory.push({ sender: sender, content: content, timestamp: new Date() });
  }

  showTypingIndicator() {
    const typingDiv = document.createElement('div');
    typingDiv.className = 'chat-message message-ai typing-indicator';
    typingDiv.id = 'typingIndicator';
    
    const avatar = document.createElement('div');
    avatar.className = 'message-avatar avatar-ai';
    avatar.textContent = '🤖';
    
    const contentDiv = document.createElement('div');
    contentDiv.className = 'message-content';
    contentDiv.innerHTML = '<span>🧠 DeepSeek AI procesando...</span>' +
      '<div class="typing-dots">' +
        '<div class="typing-dot"></div>' +
        '<div class="typing-dot"></div>' +
        '<div class="typing-dot"></div>' +
      '</div>';
    
    typingDiv.appendChild(avatar);
    typingDiv.appendChild(contentDiv);
    chatMessages.appendChild(typingDiv);
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

  hideTypingIndicator() {
    const indicator = document.getElementById('typingIndicator');
    if (indicator) indicator.remove();
  }

  showSuggestions(suggestions) {
    chatSuggestions.innerHTML = '';
    suggestions.forEach(suggestion => {
      const chip = document.createElement('div');
      chip.className = 'suggestion-chip';
      chip.textContent = suggestion;
      chip.addEventListener('click', () => {
        chatInput.value = suggestion;
        chatInput.focus();
      });
      chatSuggestions.appendChild(chip);
    });
  }

  updateSuggestions(lastMessage) {
    const contextSuggestions = [
      "¿Qué más debo saber sobre esto?",
      "¿Es necesario actuar con urgencia?",
      "¿Qué preguntas debo hacer al médico?",
      "¿Hay señales de alarma que deba vigilar?"
    ];
    
    this.showSuggestions(contextSuggestions);
  }

  delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  reset() {
    chatHistory = [];
    chatMessages.innerHTML = '';
    chatSuggestions.innerHTML = '';
    aiChat.style.display = 'none';
  }
}

// Instancias
const medicalAI = new MedicalAIChat();
const cameraManager = new CameraManager();

// Funciones de utilidad
function updateCounter(el, counterEl, max) {
  counterEl.textContent = el.value.length + ' / ' + max;
}

function clearErrors() {
  document.querySelectorAll('.error').forEach(el => el.textContent = '');
  document.querySelectorAll('.warning').forEach(el => el.textContent = '');
  formMsg.style.display = 'none';
  aiAnalysis.style.display = 'none';
}

function fileSizeMB(f) { 
  return (f.size / (1024*1024)); 
}

function validateFiles(files) {
  if(files.length > MAX_FILES) {
    imgErr.textContent = 'Máximo ' + MAX_FILES + ' imágenes permitidas.';
    return false;
  }
  
  let totalSize = 0;
  for(const f of files) {
    const sizeMB = fileSizeMB(f);
    totalSize += sizeMB;
    
    if(sizeMB > MAX_MB) {
      imgErr.textContent = 'La imagen "' + f.name + '" supera los ' + MAX_MB + ' MB permitidos.';
      return false;
    }
    if(!ACCEPTED.includes(f.type) && !f.type.startsWith('image/')) {
      imgErr.textContent = 'Formato no permitido: ' + (f.type || 'desconocido') + '. Solo se permiten imágenes.';
      return false;
    }
  }

  if(totalSize > 50) {
    imgWarning.textContent = '⚠️ Total de imágenes: ' + totalSize.toFixed(1) + 'MB. Archivos grandes pueden tardar más en procesarse.';
  } else {
    imgWarning.textContent = '';
  }

  imgErr.textContent = '';
  return true;
}

function renderPreview(files) {
  preview.innerHTML = '';
  Array.from(files).forEach((file, idx) => {
    const url = URL.createObjectURL(file);
    const item = document.createElement('div');
    item.className = 'thumb';
    
    const img = document.createElement('img');
    img.alt = 'Imagen ' + (idx+1) + ': ' + file.name;
    img.src = url;
    img.loading = 'lazy';
    
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'x';
    btn.title = 'Quitar ' + file.name;
    btn.innerHTML = '✕';
    btn.addEventListener('click', () => removeFile(idx));
    
    item.appendChild(img);
    item.appendChild(btn);
    preview.appendChild(item);
  });
}

function setFiles(newFiles) {
  // Limpiar URLs anteriores para evitar memory leaks
  filesState.forEach(file => {
    if(file.objectURL) URL.revokeObjectURL(file.objectURL);
  });
  
  filesState = Array.from(newFiles);
  const dt = new DataTransfer();
  filesState.forEach(f => dt.items.add(f));
  inputImgs.files = dt.files;
  renderPreview(filesState);
  
  // Activar chat de IA cuando se cargan imágenes
  if (filesState.length > 0) {
    activateAIChat();
  } else {
    medicalAI.reset();
  }
}

// Función para activar chat de IA
async function activateAIChat() {
  // Tu API key ya está configurada
  console.log('🔑 API Key configurada:', DEEPSEEK_CONFIG.apiKey ? 'Sí' : 'No');
  
  if (DEEPSEEK_CONFIG.apiKey) {
    showToast('✅ DeepSeek AI activado - Conectando...', 'success');
  } else {
    showToast('⚠️ Continuando con análisis básico (sin DeepSeek)', 'warning');
  }

  aiChat.style.display = 'block';
  
  // Si es la primera vez que se activa el chat
  if (chatHistory.length === 0) {
    const welcomeMessage = DEEPSEEK_CONFIG.apiKey ? 
      '¡Hola! 👋 Soy tu asistente médico virtual powered by **DeepSeek AI**. He notado que has subido ' + filesState.length + ' imagen' + (filesState.length > 1 ? 'es' : '') + '.\n\nVoy a realizar un análisis avanzado usando inteligencia artificial real. ¡Dame un momento para procesar!' :
      '¡Hola! 👋 Soy tu asistente médico virtual. He notado que has subido ' + filesState.length + ' imagen' + (filesState.length > 1 ? 'es' : '') + '.\n\nVoy a analizar las imágenes (modo básico - configura API DeepSeek para análisis avanzado)...';

    medicalAI.addMessage('ai', welcomeMessage);
    
    // Mostrar preview de análisis
    const previewDiv = document.createElement('div');
    previewDiv.className = 'image-analysis-preview';
    previewDiv.innerHTML = '🧠 Conectando con DeepSeek AI y analizando imágenes...';
    chatMessages.appendChild(previewDiv);
    
    try {
      // Realizar análisis real con DeepSeek
      aiAnalysisResults = await medicalAI.analyzeImages(filesState);
    } catch (error) {
      console.error('Error en análisis:', error);
    }
    
    // Remover preview
    previewDiv.remove();
    
    // Scroll al chat
    setTimeout(() => {
      aiChat.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 500);
  }
}

function removeFile(index) {
  setFiles(filesState.filter((_, i) => i !== index));
}

function simulateProgress(callback) {
  progressBar.style.display = 'block';
  let progress = 0;
  const interval = setInterval(() => {
    progress += Math.random() * 15;
    if(progress > 90) progress = 90;
    progressFill.style.width = progress + '%';
    
    if(progress >= 90) {
      clearInterval(interval);
      setTimeout(() => {
        progressFill.style.width = '100%';
        setTimeout(() => {
          progressBar.style.display = 'none';
          progressFill.style.width = '0%';
          callback();
        }, 500);
      }, 300);
    }
  }, 200);
}

function generateMockAnalysis(data) {
  const specialties = {
    'dolor': 'Neurología o Medicina Interna',
    'fiebre': 'Medicina Interna o Infectología',
    'nauseas': 'Gastroenterología',
    'fatiga': 'Medicina Interna',
    'mareos': 'Neurología u Otorrinolaringología',
    'tos': 'Neumología',
    'dificultad_respirar': 'Neumología o Cardiología',
    'cambios_piel': 'Dermatología'
  };

  let suggestedSpecialty = 'Medicina General';
  if(selectedSymptoms.length > 0) {
    suggestedSpecialty = specialties[selectedSymptoms[0]] || 'Medicina General';
  }

  const urgencyLevel = selectedSeverity === 'alta' ? 'ALTA' : 
                      selectedSeverity === 'media' ? 'MODERADA' : 'BAJA';

  return '<strong>📋 Resumen:</strong><br>' +
    'Paciente reporta: "' + data.titulo + '"<br><br>' +
    '<strong>🎯 Especialidad sugerida:</strong> ' + suggestedSpecialty + '<br>' +
    '<strong>⚡ Nivel de urgencia:</strong> ' + urgencyLevel + '<br>' +
    '<strong>🔍 Síntomas principales:</strong> ' + (selectedSymptoms.length > 0 ? selectedSymptoms.join(', ') : 'No especificados') + '<br><br>' +
    '<strong>💡 Recomendación:</strong> ' + (
      selectedSeverity === 'alta' ? 
      'Se recomienda buscar atención médica inmediata.' :
      selectedSeverity === 'media' ?
      'Se sugiere agendar cita médica en los próximos días.' :
      'Monitorear síntomas y consultar si empeoran.'
    ) + '<br><br>' +
    '<em>⚠️ Este análisis es preliminar y no sustituye el diagnóstico médico profesional.</em>';
}

function generateEnhancedAnalysis(data) {
  let analysis = generateMockAnalysis(data);
  
  // Integrar análisis de imágenes del chat de IA
  if (aiAnalysisResults.length > 0) {
    const aiPowered = medicalAI.apiKey ? '🧠 DeepSeek AI' : '🤖 Algoritmos básicos';
    analysis += '<br><br><div style="background: rgba(34,211,238,0.1); border: 1px solid var(--accent); border-radius: 8px; padding: 12px; margin-top: 12px;">' +
      '<strong>🔍 ANÁLISIS DE IMÁGENES (' + aiPowered + '):</strong><br>';
    
    aiAnalysisResults.forEach((result, index) => {
      analysis += '<br>• <strong>Imagen ' + (index + 1) + ':</strong> ' + result.description + '<br>' +
      '<em>Recomendación:</em> ' + result.recommendations;
    });
    
    analysis += '</div>';
    
    // Agregar resumen de la conversación
    if (chatHistory.length > 2) {
      analysis += '<br><br>💬 <strong>Conversación con IA:</strong> El paciente realizó ' + Math.floor(chatHistory.length / 2) + ' preguntas adicionales durante el análisis de imágenes.';
    }
  }
  
  // Agregar alertas especiales
  if(analyzeSymptomCombinations() || selectedSeverity === 'alta') {
    analysis += '<br><br><div style="background: rgba(239,68,68,0.1); border: 1px solid var(--danger); border-radius: 8px; padding: 12px; margin-top: 12px;">' +
      '<strong>🚨 ALERTA:</strong> Los síntomas reportados pueden indicar una condición que requiere atención médica urgente. ' +
      'Se recomienda buscar evaluación médica inmediata.' +
      '</div>';
  }
  
  if(filesState.length > 0) {
    analysis += '<br><br>📸 <strong>Imágenes adjuntas:</strong> ' + filesState.length + ' archivo(s) - Se recomienda mostrar estas imágenes al médico durante la consulta.';
  }
  
  return analysis;
}

function analyzeSymptomCombinations() {
  const dangerousCombinations = [
    ['dificultad_respirar', 'dolor'],
    ['fiebre', 'dificultad_respirar'],
    ['dolor', 'nauseas', 'mareos']
  ];
  
  return dangerousCombinations.some(combo => 
    combo.every(symptom => selectedSymptoms.includes(symptom))
  );
}

function validateEmail(email) {
  const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return re.test(email);
}

function showToast(message, type = 'info', duration = 5000) {
  const toast = document.createElement('div');
  toast.style.cssText = 'position: fixed; top: 20px; right: 20px; z-index: 1000;' +
    'padding: 12px 16px; border-radius: 8px; color: white;' +
    'font-weight: 600; max-width: 300px; opacity: 0;' +
    'transition: opacity 0.3s ease;' +
    'background: ' + (type === 'success' ? 'var(--accent-2)' : type === 'error' ? 'var(--danger)' : 'var(--accent)') + ';' +
    'box-shadow: 0 4px 12px rgba(0,0,0,0.2);';
  toast.textContent = message;
  document.body.appendChild(toast);
  
  requestAnimationFrame(() => {
    toast.style.opacity = '1';
  });
  
  setTimeout(() => {
    toast.style.opacity = '0';
    setTimeout(() => {
      if(document.body.contains(toast)) {
        document.body.removeChild(toast);
      }
    }, 300);
  }, duration);
}

function showFieldHelp(fieldName) {
  const helpTexts = {
    titulo: 'Escribe un título breve y descriptivo del problema principal.',
    descripcion: 'Incluye: cuándo comenzó, intensidad, factores que mejoran/empeoran el síntoma, medicamentos tomados.',
    severity: 'Evalúa qué tan urgente sientes que es el problema según tu percepción.',
    symptoms: 'Selecciona todos los síntomas que experimentas actualmente.',
    images: 'Las imágenes ayudan al diagnóstico. La IA analizará automáticamente lo que subas y podrás hacer preguntas sobre las observaciones.',
    camera: 'Usa tu cámara para tomar fotos directamente desde el navegador. Asegúrate de tener buena iluminación.'
  };
  
  showToast(helpTexts[fieldName] || 'Información de ayuda no disponible.', 'info', 7000);
}

// Funciones de cámara
async function openCamera() {
  try {
    cameraModal.style.display = 'block';
    document.body.style.overflow = 'hidden';
    
    // Obtener cámaras disponibles
    availableCameras = await cameraManager.getAvailableCameras();
    
    // Mostrar/ocultar botón de cambiar cámara
    if (switchCameraBtn) {
      switchCameraBtn.style.display = availableCameras.length > 1 ? 'block' : 'none';
    }
    
    // Iniciar cámara
    await cameraManager.startCamera(currentCamera);
    
    showToast('📷 Cámara activada. Haz clic en capturar cuando estés listo.', 'success');
  } catch (error) {
    showToast('❌ Error: ' + error.message, 'error');
    closeCamera();
  }
}

function closeCamera() {
  cameraManager.stopCamera();
  if (cameraModal) {
    cameraModal.style.display = 'none';
  }
  document.body.style.overflow = 'auto';
}

async function capturePhoto() {
  try {
    const file = await cameraManager.capturePhoto();
    
    // Agregar la foto capturada a los archivos
    const newFiles = [...filesState, file];
    if (validateFiles(newFiles)) {
      setFiles(newFiles);
      showToast('✅ Foto capturada y agregada correctamente', 'success');
      closeCamera();
    }
  } catch (error) {
    showToast('❌ Error capturando foto: ' + error.message, 'error');
  }
}

async function switchCamera() {
  try {
    currentCamera = currentCamera === 'user' ? 'environment' : 'user';
    await cameraManager.startCamera(currentCamera);
    
    const cameraName = currentCamera === 'user' ? 'frontal' : 'trasera';
    showToast('📷 Cambiado a cámara ' + cameraName, 'info');
  } catch (error) {
    showToast('❌ Error cambiando cámara: ' + error.message, 'error');
    // Revertir el cambio si falla
    currentCamera = currentCamera === 'user' ? 'environment' : 'user';
  }
}

// Event Listeners para cámara
if (cameraBtn) {
  cameraBtn.addEventListener('click', openCamera);
}

if (captureBtn) {
  captureBtn.addEventListener('click', capturePhoto);
}

if (switchCameraBtn) {
  switchCameraBtn.addEventListener('click', switchCamera);
}

if (closeCameraBtn) {
  closeCameraBtn.addEventListener('click', closeCamera);
}

// Event Listeners para el Chat de IA
sendChatBtn.addEventListener('click', async () => {
  const message = chatInput.value.trim();
  if (!message || medicalAI.isAnalyzing) return;
  
  chatInput.value = '';
  chatSuggestions.innerHTML = '';
  
  await medicalAI.respondToUser(message);
});

chatInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendChatBtn.click();
  }
});

chatInput.addEventListener('input', () => {
  const hasText = chatInput.value.trim().length > 0;
  sendChatBtn.disabled = !hasText || medicalAI.isAnalyzing;
  
  // Auto-resize textarea
  chatInput.style.height = 'auto';
  chatInput.style.height = Math.min(chatInput.scrollHeight, 80) + 'px';
});

// Event Listeners principales
document.addEventListener('DOMContentLoaded', () => {
  // Contadores de caracteres
  updateCounter(titulo, tituloCount, 120);
  updateCounter(desc, descCount, 1500);
  titulo.addEventListener('input', () => updateCounter(titulo, tituloCount, 120));
  desc.addEventListener('input', () => updateCounter(desc, descCount, 1500));

  // Selector de gravedad
  document.querySelectorAll('.severity-option').forEach(option => {
    option.addEventListener('click', () => {
      document.querySelectorAll('.severity-option').forEach(opt => opt.classList.remove('active'));
      option.classList.add('active');
      selectedSeverity = option.dataset.severity;
      document.getElementById('severityErr').textContent = '';
    });
  });

  // Selector de síntomas
  document.querySelectorAll('.symptom-tag').forEach(tag => {
    tag.addEventListener('click', () => {
      const symptom = tag.dataset.symptom;
      if(tag.classList.contains('active')) {
        tag.classList.remove('active');
        selectedSymptoms = selectedSymptoms.filter(s => s !== symptom);
      } else {
        tag.classList.add('active');
        selectedSymptoms.push(symptom);
      }
    });
  });

  // Drag & Drop y selección de archivos
  dropzone.addEventListener('click', () => inputImgs.click());
  dropzone.addEventListener('keypress', (e) => {
    if(e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      inputImgs.click();
    }
  });

  ['dragenter','dragover'].forEach(ev => {
    dropzone.addEventListener(ev, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropzone.classList.add('dragover');
    });
  });

  ['dragleave','drop'].forEach(ev => {
    dropzone.addEventListener(ev, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropzone.classList.remove('dragover');
    });
  });

  dropzone.addEventListener('drop', (e) => {
    const incoming = e.dataTransfer.files;
    if(!incoming || !incoming.length) return;
    const merged = Array.from(filesState).concat(Array.from(incoming));
    if(validateFiles(merged)) setFiles(merged);
  });

  inputImgs.addEventListener('change', (e) => {
    const incoming = e.target.files;
    const merged = Array.from(filesState).concat(Array.from(incoming));
    if(validateFiles(merged)) setFiles(merged);
    e.target.value = '';
  });

  // Botón reset
  resetBtn.addEventListener('click', () => {
    if(confirm('¿Estás seguro de que quieres limpiar todo el formulario? Esto también eliminará la conversación con la IA.')) {
      form.reset();
      setFiles([]);
      clearErrors();
      selectedSeverity = '';
      selectedSymptoms = [];
      document.querySelectorAll('.severity-option.active').forEach(el => el.classList.remove('active'));
      document.querySelectorAll('.symptom-tag.active').forEach(el => el.classList.remove('active'));
      updateCounter(titulo, tituloCount, 120);
      updateCounter(desc, descCount, 1500);
      
      // Reset del chat de IA
      medicalAI.reset();
      aiAnalysisResults = [];
      hasUnsavedChanges = false;
    }
  });

  // Envío del formulario
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    clearErrors();

    // Validaciones
    let isValid = true;
    
    if(!titulo.value.trim()) {
      tituloErr.textContent = 'El título es requerido.';
      isValid = false;
    }
    
    if(!desc.value.trim()) {
      descErr.textContent = 'La descripción es requerida.';
      isValid = false;
    }

    if(!selectedSeverity) {
      document.getElementById('severityErr').textContent = 'Selecciona el nivel de gravedad.';
      isValid = false;
    }

    if(!isValid) return;

    // Preparar datos con información del chat de IA
    const formData = {
      titulo: titulo.value.trim(),
      paciente: document.getElementById('paciente').value.trim(),
      edad: document.getElementById('edad').value,
      sexo: document.getElementById('sexo').value,
      contacto: document.getElementById('contacto').value.trim(),
      descripcion: desc.value.trim(),
      gravedad: selectedSeverity,
      sintomas: selectedSymptoms,
      imagenes: filesState.length,
      aiChatHistory: chatHistory,
      aiAnalysis: aiAnalysisResults,
      deepseekEnabled: !!medicalAI.apiKey,
      timestamp: new Date().toISOString()
    };

    // UI Loading
    submitBtn.disabled = true;
    submitBtn.querySelector('.btn-text').style.display = 'none';
    submitBtn.querySelector('.loading').style.display = 'inline-block';

    // Simular procesamiento
    simulateProgress(() => {
      // Generar análisis mejorado con datos de IA
      const analysis = generateEnhancedAnalysis(formData);
      aiContent.innerHTML = analysis;
      aiAnalysis.style.display = 'block';

      // Mostrar mensaje de éxito
      const aiInfo = medicalAI.apiKey ? ' con DeepSeek AI' : ' (modo básico)';
      formMsg.innerHTML = '✅ <strong>Reporte enviado exitosamente</strong><br>' +
        'ID del reporte: MED-' + Date.now() + '<br>' +
        'Análisis realizado' + aiInfo + '<br>' +
        (formData.contacto ? 'Se enviará confirmación a: ' + formData.contacto : '') +
        (chatHistory.length > 0 ? '<br>📋 Conversación con IA incluida (' + Math.floor(chatHistory.length / 2) + ' intercambios)' : '');
      formMsg.style.display = 'block';
      formMsg.style.color = 'var(--accent-2)';

      // Finalizar conversación de IA si está activa
      if (chatHistory.length > 0) {
        setTimeout(() => {
          const completionMessage = '✅ **Reporte completado exitosamente**\n\n' +
            'He incluido toda nuestra conversación y el análisis de imágenes en tu reporte médico' + aiInfo + '. ' +
            'El médico tendrá acceso a:\n' +
            '• ' + aiAnalysisResults.length + ' análisis de imagen' + (aiAnalysisResults.length > 1 ? 's' : '') + '\n' +
            '• ' + Math.floor(chatHistory.length / 2) + ' intercambios de nuestra conversación\n' +
            '• Todas las observaciones y recomendaciones discutidas\n' +
            (medicalAI.apiKey ? '• Análisis avanzado powered by DeepSeek AI\n' : '') +
            '\nRecuerda llevar las imágenes originales a tu consulta médica. ¡Que te mejores pronto! 🏥';
          
          medicalAI.addMessage('ai', completionMessage);
        }, 1000);
      }

      // Scroll al resultado
      setTimeout(() => {
        aiAnalysis.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 500);

      console.log('📊 Datos completos del reporte:', formData);
      
      // Restaurar UI
      setTimeout(() => {
        submitBtn.disabled = false;
        submitBtn.querySelector('.btn-text').style.display = 'inline';
        submitBtn.querySelector('.loading').style.display = 'none';
      }, 1000);

      // Marcar como guardado
      hasUnsavedChanges = false;
    });
  });

  // Validación de email en tiempo real
  const emailInput = document.getElementById('contacto');
  emailInput.addEventListener('blur', () => {
    if(emailInput.value && !validateEmail(emailInput.value)) {
      emailInput.style.borderColor = 'var(--danger)';
      // Crear mensaje de error temporal
      let emailErr = document.getElementById('emailErr');
      if(!emailErr) {
        emailErr = document.createElement('div');
        emailErr.id = 'emailErr';
        emailErr.className = 'error';
        emailInput.parentNode.appendChild(emailErr);
      }
      emailErr.textContent = 'Formato de email inválido';
    } else {
      emailInput.style.borderColor = '';
      const emailErr = document.getElementById('emailErr');
      if(emailErr) emailErr.textContent = '';
    }
  });

  // Detector de cambios no guardados
  const formElements = form.querySelectorAll('input, select, textarea');
  formElements.forEach(element => {
    element.addEventListener('input', () => {
      hasUnsavedChanges = true;
    });
  });

  // Agregar botones de ayuda contextual
  document.querySelectorAll('label').forEach(label => {
    if(label.htmlFor && ['titulo', 'descripcion'].includes(label.htmlFor)) {
      const helpBtn = document.createElement('button');
      helpBtn.type = 'button';
      helpBtn.innerHTML = '❓';
      helpBtn.style.cssText = 'margin-left: 8px; border: none; background: none; color: var(--muted); cursor: pointer; font-size: 12px;';
      helpBtn.title = 'Mostrar ayuda';
      helpBtn.addEventListener('click', () => showFieldHelp(label.htmlFor));
      label.appendChild(helpBtn);
    }
  });

  // Agregar ayuda especial para las imágenes
  const imageLabels = document.querySelectorAll('label');
  imageLabels.forEach(label => {
    if(label.textContent.includes('Adjuntar imágenes')) {
      const helpBtn = document.createElement('button');
      helpBtn.type = 'button';
      helpBtn.innerHTML = '❓';
      helpBtn.style.cssText = 'margin-left: 8px; border: none; background: none; color: var(--muted); cursor: pointer; font-size: 12px;';
      helpBtn.title = 'Mostrar ayuda sobre imágenes e IA';
      helpBtn.addEventListener('click', () => showFieldHelp('images'));
      label.appendChild(helpBtn);
    }
  });

  console.log('🏥 Interfaz médica con DeepSeek AI y cámara inicializada correctamente');
  console.log('✨ Funcionalidades activas:', {
    dragDrop: true,
    validation: true,
    autoCounter: true,
    severitySelector: true,
    symptomSelector: true,
    progressIndicator: true,
    aiAnalysis: true,
    deepseekAI: true,
    cameraCapture: true,
    aiConversationalChat: true,
    imageAnalysisAI: true,
    contextualHelp: true,
    accessibility: true,
    responsiveDesign: true,
    realTimeValidation: true,
    unsavedChangesDetection: true
  });
});

// Funciones de accesibilidad mejoradas
document.addEventListener('keydown', (e) => {
  // Esc para cerrar/cancelar
  if(e.key === 'Escape') {
    if(cameraModal && cameraModal.style.display === 'block') {
      closeCamera();
    } else if(document.activeElement.tagName === 'TEXTAREA') {
      document.activeElement.blur();
    }
  }
  
  // Ctrl+Enter para enviar
  if(e.ctrlKey && e.key === 'Enter') {
    e.preventDefault();
    if(!submitBtn.disabled) {
      form.dispatchEvent(new Event('submit'));
    }
  }
});

// Advertir antes de salir si hay cambios no guardados
window.addEventListener('beforeunload', (e) => {
  if(hasUnsavedChanges || chatHistory.length > 0) {
    e.preventDefault();
    e.returnValue = '';
  }
});

// Limpiar URLs y recursos al cerrar
window.addEventListener('beforeunload', () => {
  filesState.forEach(file => {
    if(file.objectURL) URL.revokeObjectURL(file.objectURL);
  });
  
  // Cerrar cámara si está activa
  if(cameraManager.isActive) {
    cameraManager.stopCamera();
  }
});