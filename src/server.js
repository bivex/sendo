/**
 * Copyright (c) 2025 Bivex
 *
 * Author: Bivex
 * Available for contact via email: support@b-b.top
 * For up-to-date contact information:
 * https://github.com/bivex
 *
 * Created: 2025-12-30T04:53:49
 * Last Updated: 2025-12-30T06:08:06
 *
 * Licensed under the MIT License.
 * Commercial licensing available upon request.
 */

/**
 * Telegram Text Sender Backend Server
 * Production-ready Node.js server for secure Telegram bot integration
 */

require('dotenv').config();
const express = require('express');
const multer = require('multer');
const axios = require('axios');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3001;

// Конфигурация с валидацией
const TELEGRAM_CONFIG = {
    BOT_TOKEN: process.env.BOT_TOKEN,
    CHAT_ID: process.env.CHAT_ID,
    API_BASE: 'https://api.telegram.org/bot',
    MAX_RETRIES: parseInt(process.env.MAX_RETRIES) || 3,
    REQUEST_TIMEOUT: parseInt(process.env.REQUEST_TIMEOUT) || 30000
};

// Валидация обязательных переменных окружения
function validateEnvironment() {
    const required = ['BOT_TOKEN', 'CHAT_ID'];
    const missing = required.filter(key => !process.env[key] || process.env[key] === `YOUR_${key}_HERE`);

    if (missing.length > 0) {
        console.error('❌ Отсутствуют обязательные переменные окружения:', missing.join(', '));
        console.error('📝 Создайте файл .env на основе env-example.txt');
        process.exit(1);
    }
}

// Проверка конфигурации
function isValidConfig() {
    return TELEGRAM_CONFIG.BOT_TOKEN &&
           TELEGRAM_CONFIG.CHAT_ID &&
           TELEGRAM_CONFIG.BOT_TOKEN !== 'YOUR_BOT_TOKEN_HERE' &&
           TELEGRAM_CONFIG.CHAT_ID !== 'YOUR_CHAT_ID_HERE';
}

// Настройка CORS
const corsOptions = {
    origin: process.env.NODE_ENV === 'production'
        ? process.env.ALLOWED_ORIGINS?.split(',') || false
        : true,
    methods: ['GET', 'POST'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
    maxAge: 86400 // 24 hours
};

// Middleware
app.use(helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'", "'unsafe-inline'", "http://localhost:8081"],
            scriptSrcAttr: ["'unsafe-inline'", "'unsafe-hashes'"], // Разрешить inline event handlers
            styleSrc: ["'self'", "'unsafe-inline'"],
            imgSrc: ["'self'", "data:", "blob:"],
            connectSrc: ["'self'", "http://localhost:8081"], // Разрешаем подключения к серверу чата
            fontSrc: ["'self'"],
            objectSrc: ["'none'"],
            mediaSrc: ["'self'"],
            frameSrc: ["http://localhost:8081"],
            // Запрещаем формы на внешние сайты
            formAction: ["'self'"],
            upgradeInsecureRequests: [],
        },
    },
    // Отключить HSTS для локальной разработки
    hsts: false,
}));
app.use(cors(corsOptions));

// Middleware для проверки API запросов
function apiSecurityMiddleware(req, res, next) {
    // Проверяем Origin/Referer для API запросов
    const origin = req.headers.origin || req.headers.referer;
    const allowedOrigins = [
        'http://localhost:3001',
        'http://127.0.0.1:3001',
        req.protocol + '://' + req.headers.host
    ];

    // В продакшене добавить реальный домен
    if (process.env.NODE_ENV === 'production' && process.env.ALLOWED_ORIGINS) {
        allowedOrigins.push(...process.env.ALLOWED_ORIGINS.split(','));
    }

    const isAllowedOrigin = !origin || allowedOrigins.some(allowed =>
        origin.startsWith(allowed)
    );

    if (!isAllowedOrigin) {
        console.warn(`🚫 Заблокирован API запрос с неразрешенного origin: ${origin}`);
        return res.status(403).json({
            error: 'Доступ запрещен',
            message: 'Запрос с неразрешенного источника'
        });
    }

    // Добавляем заголовки безопасности
    res.set({
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'X-API-Server': 'Telegram-Sender-Server'
    });

    next();
}

// Применяем middleware безопасности ко всем API роутам
app.use('/api/', apiSecurityMiddleware);

// Rate limiting
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 100, // limit each IP to 100 requests per windowMs
    message: {
        error: 'Слишком много запросов с этого IP, попробуйте позже',
        retryAfter: 900
    },
    standardHeaders: true,
    legacyHeaders: false,
});
app.use('/api/', limiter);

// Body parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Логирование запросов
app.use((req, res, next) => {
    const timestamp = new Date().toISOString();
    console.log(`[${timestamp}] ${req.method} ${req.path} - ${req.ip}`);
    next();
});

// Middleware для блокировки чувствительных файлов
app.use((req, res, next) => {
    const sensitiveFiles = ['config.js', '.env', 'server.js'];
    const fileName = req.path.split('/').pop();

    if (sensitiveFiles.includes(fileName)) {
        console.warn(`🚫 Заблокирован доступ к чувствительному файлу: ${req.path}`);
        return res.status(403).send('Access denied - sensitive file');
    }

    next();
});

// Статические файлы
app.use(express.static(path.join(__dirname, 'public'), {
    maxAge: process.env.NODE_ENV === 'production' ? '1d' : '0',
    etag: true,
    setHeaders: (res, path) => {
        // Устанавливаем правильные заголовки для предотвращения mixed content
        if (path.endsWith('.js')) {
            res.set('Content-Type', 'application/javascript');
        } else if (path.endsWith('.css')) {
            res.set('Content-Type', 'text/css');
        } else if (path.endsWith('.html')) {
            res.set('Content-Type', 'text/html');
            // Для HTML страниц в разработке отключаем кэширование
            if (process.env.NODE_ENV !== 'production') {
                res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
                res.set('Pragma', 'no-cache');
                res.set('Expires', '0');
            }
        }
        // Запрещаем iframe embedding для безопасности
        res.set('X-Frame-Options', 'DENY');
    }
}));

// Настройка multer для загрузки файлов
const storage = multer.memoryStorage();
const upload = multer({
    storage: storage,
    limits: {
        fileSize: 10 * 1024 * 1024, // 10MB limit
        files: 1
    },
    fileFilter: (req, file, cb) => {
        // Разрешаем только изображения
        if (file.mimetype.startsWith('image/')) {
            cb(null, true);
        } else {
            cb(new Error('Разрешены только файлы изображений'));
        }
    }
});

// Middleware для парсинга multipart form data
const uploadFields = upload.fields([
    { name: 'screenshot', maxCount: 1 },
    { name: 'text', maxCount: 1 },
    { name: 'url', maxCount: 1 },
    { name: 'timestamp', maxCount: 1 }
]);

/**
 * Валидация и санитизация входных данных
 */
function validateAndSanitizeInput(data) {
    const errors = [];

    // Валидация текста
    if (!data.text || typeof data.text !== 'string') {
        errors.push('Текст сообщения обязателен и должен быть строкой');
    } else if (data.text.trim().length === 0) {
        errors.push('Текст сообщения не может быть пустым');
    } else if (data.text.length > 4096) { // Telegram limit
        errors.push('Текст сообщения слишком длинный (максимум 4096 символов)');
    }

    // Санитизация URL
    if (data.url) {
        try {
            new URL(data.url);
        } catch {
            errors.push('Некорректный URL');
        }
    }

    // Timestamp валидация отключена - принимаем любой формат

    return {
        isValid: errors.length === 0,
        errors,
        sanitized: {
            text: data.text?.trim(),
            url: data.url,
            timestamp: data.timestamp || new Date().toLocaleString('ru-RU')
        }
    };
}

/**
 * Отправка запроса в Telegram с повторными попытками
 */
async function sendToTelegram(endpoint, data, retries = TELEGRAM_CONFIG.MAX_RETRIES, axiosOptions = {}) {
    console.log(`🌐 Отправка запроса в Telegram API:`);
    console.log(`   URL: ${endpoint}`);
    console.log(`   Попыток: ${typeof retries === 'number' ? retries : 'default'}`);
    console.log(`   Таймаут: ${TELEGRAM_CONFIG.REQUEST_TIMEOUT}ms`);
    console.log(`   Дополнительные опции:`, axiosOptions);

    for (let attempt = 1; attempt <= retries; attempt++) {
        const attemptStart = Date.now();
        console.log(`🔄 Попытка ${attempt}/${retries}...`);

        try {
            console.log(`📡 Выполнение HTTP запроса...`);
            const response = await axios.post(endpoint, data, {
                timeout: TELEGRAM_CONFIG.REQUEST_TIMEOUT,
                headers: {
                    'User-Agent': 'Telegram-Text-Sender/1.0',
                    ...axiosOptions.headers
                },
                ...axiosOptions
            });

            const attemptTime = Date.now() - attemptStart;
            console.log(`⚡ Запрос выполнен за ${attemptTime}ms`);
            console.log(`📊 HTTP статус: ${response.status}`);
            console.log(`📄 Ответ API:`, {
                ok: response.data.ok,
                description: response.data.description,
                error_code: response.data.error_code,
                hasResult: !!response.data.result
            });

            if (response.data.ok) {
                console.log(`✅ Успешная отправка!`);
                return response.data;
            } else {
                console.error(`❌ API вернул ошибку: ${response.data.description} (код: ${response.data.error_code})`);
                throw new Error(`Telegram API: ${response.data.description}`);
            }
        } catch (error) {
            const attemptTime = Date.now() - attemptStart;
            console.error(`💥 Ошибка в попытке ${attempt} (${attemptTime}ms):`, {
                message: error.message,
                code: error.code,
                status: error.response?.status,
                isRetryable: error.code === 'ECONNRESET' || error.code === 'ETIMEDOUT' || error.response?.status >= 500
            });

            const isLastAttempt = attempt === retries;
            const isRetryableError = error.code === 'ECONNRESET' ||
                                   error.code === 'ETIMEDOUT' ||
                                   error.response?.status >= 500;

            if (!isLastAttempt && isRetryableError) {
                const delay = 1000 * attempt;
                console.warn(`⏳ Повторная попытка через ${delay}ms...`);
                await new Promise(resolve => setTimeout(resolve, delay)); // Exponential backoff
                continue;
            }

            console.error(`❌ Все попытки исчерпаны. Финальная ошибка:`, error.message);
            throw error;
        }
    }
}

/**
 * Отправка текстового сообщения
 */
app.post('/api/send-message', async (req, res) => {
    const startTime = Date.now();

    try {
        // Валидация входных данных
        const validation = validateAndSanitizeInput(req.body);
        if (!validation.isValid) {
            return res.status(400).json({
                error: 'Ошибка валидации',
                details: validation.errors
            });
        }

        if (!isValidConfig()) {
            return res.status(500).json({ error: 'Ошибка конфигурации сервера' });
        }

        const { text, url, timestamp } = validation.sanitized;

        // Формируем текст сообщения
        let messageText = `📝 Выделенный текст:\n${text}\n\n`;
        messageText += `🕒 Время: ${timestamp}\n`;

        if (url) {
            messageText += `🔗 Страница: ${url}\n`;
        }

        // Отправка в Telegram
        const result = await sendToTelegram(
            `${TELEGRAM_CONFIG.API_BASE}${TELEGRAM_CONFIG.BOT_TOKEN}/sendMessage`,
            {
                chat_id: TELEGRAM_CONFIG.CHAT_ID,
                text: messageText,
                parse_mode: 'HTML',
                disable_web_page_preview: false
            }
        );

        const processingTime = Date.now() - startTime;
        console.log(`✅ Сообщение отправлено за ${processingTime}ms, ID: ${result.result.message_id}`);

        res.json({
            success: true,
            message_id: result.result.message_id,
            processing_time: processingTime
        });

    } catch (error) {
        const processingTime = Date.now() - startTime;
        console.error(`❌ Ошибка отправки сообщения (${processingTime}ms):`, error.message);

        // Определяем тип ошибки для соответствующего HTTP статуса
        let statusCode = 500;
        if (error.message.includes('Telegram API')) {
            statusCode = 502; // Bad Gateway
        } else if (error.code === 'ECONNREFUSED') {
            statusCode = 503; // Service Unavailable
        }

        res.status(statusCode).json({
            error: 'Ошибка отправки сообщения',
            details: process.env.NODE_ENV === 'development' ? error.message : 'Внутренняя ошибка сервера',
            processing_time: processingTime
        });
    }
});

/**
 * Отправка сообщения с изображением
 */
app.post('/api/send-with-image', uploadFields, async (req, res) => {
    const startTime = Date.now();
    console.log('🚀 Starting send-with-image request');

    try {
        // Отладочная информация
        console.log('📤 Send with image request:', {
            body: req.body,
            files: req.files ? Object.keys(req.files) : 'no files',
            contentType: req.headers['content-type']
        });

        // Получаем данные из req.body (для текстовых полей)
        const text = req.body.text;
        const url = req.body.url;
        const timestamp = req.body.timestamp;
        const screenshot = req.files && req.files.screenshot && req.files.screenshot[0];

        console.log('📋 Extracted data:', { text, url, timestamp, hasScreenshot: !!screenshot });

        // Валидация входных данных
        const validation = validateAndSanitizeInput({ text, url, timestamp });
        console.log('🔍 Validation result:', {
            isValid: validation.isValid,
            errors: validation.errors,
            sanitized: validation.sanitized
        });

        if (!validation.isValid) {
            console.log('❌ Validation failed:', validation.errors);
            return res.status(400).json({
                error: 'Ошибка валидации',
                details: validation.errors
            });
        }

        if (!screenshot) {
            return res.status(400).json({ error: 'Изображение обязательно для этого типа отправки' });
        }

        // Проверка размера файла
        console.log('📏 Проверка размера файла:', {
            size: screenshot.size,
            maxSize: 10 * 1024 * 1024,
            isValid: screenshot.size <= 10 * 1024 * 1024
        });

        if (screenshot.size > 10 * 1024 * 1024) { // 10MB
            console.log('❌ Размер файла превышает лимит');
            return res.status(400).json({ error: 'Размер изображения превышает 10MB' });
        }

        console.log('🔧 Проверка конфигурации...');
        if (!isValidConfig()) {
            console.log('❌ Конфигурация невалидна');
            return res.status(500).json({ error: 'Ошибка конфигурации сервера' });
        }
        console.log('✅ Конфигурация валидна');

        const { text: sanitizedText, url: sanitizedUrl, timestamp: sanitizedTimestamp } = validation.sanitized;
        console.log('📝 Подготовка сообщения:', {
            sanitizedText: sanitizedText.substring(0, 50) + (sanitizedText.length > 50 ? '...' : ''),
            sanitizedUrl,
            sanitizedTimestamp
        });

        // Формируем текст сообщения
        let messageText = `📝 Выделенный текст:\n${sanitizedText}\n\n`;
        messageText += `🕒 Время: ${sanitizedTimestamp}\n`;

        if (sanitizedUrl) {
            messageText += `🔗 Страница: ${sanitizedUrl}\n`;
        }

        console.log('📨 Финальный текст сообщения:', {
            length: messageText.length,
            preview: messageText.substring(0, 100) + (messageText.length > 100 ? '...' : '')
        });

        // Создаем FormData для отправки файла
        console.log('📦 Создание FormData...');
        const FormData = require('form-data');
        const formData = new FormData();

        const filename = `screenshot_${Date.now()}.png`;
        console.log('🖼️ Подготовка файла:', {
            filename,
            originalName: screenshot.originalname,
            mimetype: screenshot.mimetype,
            size: screenshot.size
        });

        formData.append('chat_id', TELEGRAM_CONFIG.CHAT_ID);
        formData.append('photo', screenshot.buffer, {
            filename: filename,
            contentType: screenshot.mimetype || 'image/png'
        });
        formData.append('caption', messageText);
        formData.append('parse_mode', 'HTML');

        console.log('🚀 Отправка в Telegram API...');
        console.log('🔗 URL:', `${TELEGRAM_CONFIG.API_BASE}${TELEGRAM_CONFIG.BOT_TOKEN.replace(/./g, '*')}/sendPhoto`);
        console.log('📊 Chat ID:', TELEGRAM_CONFIG.CHAT_ID);

        // Отправка в Telegram
        const result = await sendToTelegram(
            `${TELEGRAM_CONFIG.API_BASE}${TELEGRAM_CONFIG.BOT_TOKEN}/sendPhoto`,
            formData,
            TELEGRAM_CONFIG.MAX_RETRIES,
            {
                headers: formData.getHeaders()
            }
        );

        console.log('✅ Ответ от Telegram API:', result);

        const processingTime = Date.now() - startTime;
        console.log(`✅ Сообщение с изображением отправлено за ${processingTime}ms, ID: ${result?.result?.message_id || 'unknown'}`);

        res.json({
            success: true,
            message_id: result?.result?.message_id,
            file_size: screenshot.size,
            processing_time: processingTime
        });

    } catch (error) {
        const processingTime = Date.now() - startTime;
        console.error(`💥 Критическая ошибка в send-with-image (${processingTime}ms):`);
        console.error(`   Тип ошибки: ${error.constructor.name}`);
        console.error(`   Сообщение: ${error.message}`);
        console.error(`   Stack:`, error.stack);

        // Специфическая обработка ошибок multer
        if (error instanceof multer.MulterError) {
            let errorMessage = 'Ошибка загрузки файла';
            if (error.code === 'LIMIT_FILE_SIZE') {
                errorMessage = 'Размер файла превышает допустимый лимит';
            } else if (error.code === 'LIMIT_UNEXPECTED_FILE') {
                errorMessage = 'Неожиданный файл в запросе';
            }

            console.error(`❌ Multer ошибка (${processingTime}ms):`, {
                code: error.code,
                field: error.field,
                message: errorMessage
            });

            return res.status(400).json({
                error: errorMessage,
                code: error.code,
                processing_time: processingTime
            });
        }

        // Анализ ошибки Telegram API
        let statusCode = 500;
        let errorCategory = 'unknown';

        if (error.message.includes('Telegram API')) {
            statusCode = 502;
            errorCategory = 'telegram_api';
            console.error(`🚫 Ошибка Telegram API:`, error.message);
        } else if (error.code === 'ECONNREFUSED') {
            statusCode = 503;
            errorCategory = 'connection_refused';
            console.error(`🔌 Отказ в соединении с Telegram API`);
        } else if (error.code === 'ETIMEDOUT') {
            statusCode = 504;
            errorCategory = 'timeout';
            console.error(`⏰ Таймаут при подключении к Telegram API`);
        } else if (error.response) {
            statusCode = 502;
            errorCategory = 'http_error';
            console.error(`🌐 HTTP ошибка:`, {
                status: error.response.status,
                statusText: error.response.statusText,
                data: error.response.data
            });
        }

        console.error(`📊 Финальный статус ответа: ${statusCode} (${errorCategory})`);

        res.status(statusCode).json({
            error: 'Ошибка отправки с изображением',
            category: errorCategory,
            details: process.env.NODE_ENV === 'development' ? error.message : 'Внутренняя ошибка сервера',
            processing_time: processingTime,
            timestamp: new Date().toISOString()
        });
    }
});

/**
 * Проверка статуса сервера
 */
app.get('/api/health', async (req, res) => {
    console.log(`[${new Date().toISOString()}] Health check requested from ${req.ip}`);

    try {
        const health = {
            status: 'ok',
            timestamp: new Date().toISOString(),
            uptime: process.uptime(),
            memory: process.memoryUsage(),
            config_valid: isValidConfig(),
            environment: process.env.NODE_ENV || 'development',
            version: require('../package.json').version,
            node_version: process.version,
            pid: process.pid
        };

        // Всегда возвращаем 200 для health check, если сервер работает
        // Статус telegram_connected не влияет на общий статус сервера
        if (!health.config_valid) {
            health.status = 'warning';
            health.message = 'Configuration not valid - check BOT_TOKEN and CHAT_ID';
        }

        // Проверка подключения к Telegram API (опционально)
        try {
            const testResponse = await axios.get(`${TELEGRAM_CONFIG.API_BASE}${TELEGRAM_CONFIG.BOT_TOKEN}/getMe`, {
                timeout: 5000
            });
            health.telegram_connected = testResponse.data.ok;
            health.bot_info = testResponse.data.ok ? {
                username: testResponse.data.result.username,
                first_name: testResponse.data.result.first_name
            } : null;
        } catch (error) {
            health.telegram_connected = false;
            health.telegram_error = error.message;
            // Не делаем статус 503 из-за проблем с Telegram
        }

        console.log(`[${new Date().toISOString()}] Health check response: ${health.status}`);

        // Заголовки для предотвращения кэширования
        res.set({
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            'Pragma': 'no-cache',
            'Expires': '0',
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type, Authorization'
        });

        res.status(200).json(health);

    } catch (error) {
        console.error(`[${new Date().toISOString()}] Health check error:`, error);
        res.status(503).json({
            status: 'error',
            timestamp: new Date().toISOString(),
            error: 'Health check failed',
            details: process.env.NODE_ENV === 'development' ? error.message : undefined
        });
    }
});

/**
 * Получение информации о боте
 */
app.get('/api/bot-info', async (req, res) => {
    try {
        if (!isValidConfig()) {
            return res.status(500).json({ error: 'Ошибка конфигурации сервера' });
        }

        const response = await axios.get(`${TELEGRAM_CONFIG.API_BASE}${TELEGRAM_CONFIG.BOT_TOKEN}/getMe`);

        if (response.data.ok) {
            res.json({
                success: true,
                bot: {
                    id: response.data.result.id,
                    username: response.data.result.username,
                    first_name: response.data.result.first_name,
                    can_join_groups: response.data.result.can_join_groups,
                    can_read_all_group_messages: response.data.result.can_read_all_group_messages,
                    supports_inline_queries: response.data.result.supports_inline_queries
                }
            });
        } else {
            throw new Error(response.data.description);
        }
    } catch (error) {
        console.error('Ошибка получения информации о боте:', error.message);
        res.status(500).json({
            error: 'Ошибка получения информации о боте',
            details: process.env.NODE_ENV === 'development' ? error.message : undefined
        });
    }
});

/**
 * Тестовая отправка (только в development режиме)
 */
if (process.env.NODE_ENV !== 'production') {
    app.post('/api/test-send', async (req, res) => {
        const testMessage = {
            text: '🧪 Тестовое сообщение от Telegram Text Sender',
            timestamp: new Date().toLocaleString('ru-RU'),
            url: `http://localhost:${PORT}`
        };

        try {
            const response = await axios.post(`http://localhost:${PORT}/api/send-message`, testMessage);
            res.json({
                success: true,
                message: 'Тестовое сообщение отправлено',
                response: response.data
            });
        } catch (error) {
            res.status(500).json({
                error: 'Ошибка отправки тестового сообщения',
                details: error.message
            });
        }
    });
}

// Диагностика API для браузера
app.get('/api/diag', (req, res) => {
    res.set({
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Access-Control-Allow-Origin': '*'
    });
    res.json({
        message: 'API работает корректно',
        timestamp: new Date().toISOString(),
        userAgent: req.get('User-Agent'),
        ip: req.ip,
        cors: 'enabled'
    });
});

// Обработка 404
app.use((req, res) => {
    res.status(404).json({
        error: 'Endpoint не найден',
        message: `Путь ${req.method} ${req.path} не существует`,
        available_endpoints: [
            'GET /api/health',
            'GET /api/diag',
            'GET /api/bot-info',
            'POST /api/send-message',
            'POST /api/send-with-image',
            ...(process.env.NODE_ENV !== 'production' ? ['POST /api/test-send'] : [])
        ],
        timestamp: new Date().toISOString()
    });
});

// Обработка ошибок
app.use((error, req, res, next) => {
    console.error('Необработанная ошибка:', error);

    // Не показывать детали ошибки в продакшене
    const isDevelopment = process.env.NODE_ENV === 'development';

    res.status(500).json({
        error: 'Внутренняя ошибка сервера',
        details: isDevelopment ? error.message : undefined,
        stack: isDevelopment ? error.stack : undefined
    });
});

// Graceful shutdown
process.on('SIGTERM', () => {
    console.log('📴 Получен сигнал SIGTERM, завершаем работу...');
    server.close(() => {
        console.log('✅ Сервер gracefully завершен');
        process.exit(0);
    });
});

process.on('SIGINT', () => {
    console.log('📴 Получен сигнал SIGINT, завершаем работу...');
    server.close(() => {
        console.log('✅ Сервер gracefully завершен');
        process.exit(0);
    });
});

// Валидация окружения перед запуском
validateEnvironment();

// Запуск сервера
const server = app.listen(PORT, () => {
    console.log('🚀 ==========================================');
    console.log(`📡 Сервер запущен на порту ${PORT}`);
    console.log(`🌐 Среда: ${process.env.NODE_ENV || 'development'}`);
    console.log(`📱 Telegram бот интеграция: ${isValidConfig() ? '✅ готова' : '❌ не настроена'}`);
    console.log(`📖 API доступно по адресу: http://localhost:${PORT}/api/`);
    console.log(`🔗 Frontend: http://localhost:${PORT}/`);
    if (process.env.NODE_ENV !== 'production') {
        console.log(`🧪 Тестовый endpoint: http://localhost:${PORT}/api/test-send`);
    }
    console.log('🚀 ==========================================');
});

// Обработка не пойманных исключений
process.on('uncaughtException', (error) => {
    console.error('💥 Не пойманное исключение:', error);
    process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
    console.error('💥 Не обработанный rejection:', reason);
    process.exit(1);
});

module.exports = app;
