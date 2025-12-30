/**
 * Copyright (c) 2025 Bivex
 *
 * Author: Bivex
 * Available for contact via email: support@b-b.top
 * For up-to-date contact information:
 * https://github.com/bivex
 *
 * Created: 2025-12-30T04:52:35
 * Last Updated: 2025-12-30T06:07:48
 *
 * Licensed under the MIT License.
 * Commercial licensing available upon request.
 */

/**
 * Telegram Text Sender - Vanilla JS Application
 * Отправка выделенного текста в Telegram-бот
 */

// Все API запросы идут через защищенный серверный endpoint
// Токены хранятся только на сервере и недоступны клиентскому коду

// DOM элементы
const elements = {
    sendButton: document.getElementById('sendButton'),
    includeScreenshot: document.getElementById('includeScreenshot'),
    includeUrl: document.getElementById('includeUrl'),
    status: document.getElementById('status'),
    helpPopover: document.getElementById('helpPopover')
};

// Состояние приложения
let selectedText = '';
let selectionRange = null;

/**
 * Инициализация приложения
 */
function init() {
    setupEventListeners();
    showStatus('Приложение готово. Выделите текст и нажмите кнопку отправки.', 'success');

    // Подсказка всегда видна внизу страницы
}

/**
 * Настройка обработчиков событий
 */
function setupEventListeners() {
    // Обработчик выделения текста
    document.addEventListener('selectionchange', handleSelectionChange);
    document.addEventListener('mouseup', handleMouseUp);
    document.addEventListener('keyup', handleKeyUp);

    // Обработчик кнопки отправки
    elements.sendButton.addEventListener('click', handleSendClick);

    // Обработчики настроек
    elements.includeScreenshot.addEventListener('change', updateButtonVisibility);
    elements.includeUrl.addEventListener('change', updateButtonVisibility);
}

/**
 * Обработчик изменения выделения
 */
function handleSelectionChange() {
    const selection = window.getSelection();
    const text = selection.toString().trim();

    if (text.length > 0) {
        selectedText = text;
        selectionRange = selection.getRangeAt(0);
        showSendButton();
    } else {
        selectedText = '';
        selectionRange = null;
        hideSendButton();
    }
}

/**
 * Обработчик отпускания кнопки мыши
 */
function handleMouseUp(event) {
    // Не показывать кнопку если кликнули на самой кнопке
    if (event.target.closest('#sendButton')) {
        return;
    }

    // Небольшая задержка для корректной работы selectionchange
    setTimeout(() => {
        updateButtonVisibility();
    }, 10);
}

/**
 * Обработчик отпускания клавиш
 */
function handleKeyUp(event) {
    // Обновляем видимость кнопки при навигации клавишами
    setTimeout(() => {
        updateButtonVisibility();
    }, 10);
}

/**
 * Обновление видимости кнопки отправки
 */
function updateButtonVisibility() {
    if (selectedText.length > 0) {
        showSendButton();
    } else {
        hideSendButton();
    }
}

/**
 * Показать кнопку отправки
 */
function showSendButton() {
    elements.sendButton.classList.remove('hidden');
    positionSendButton();
}

/**
 * Скрыть кнопку отправки
 */
function hideSendButton() {
    elements.sendButton.classList.add('hidden');
}

/**
 * Позиционирование кнопки отправки рядом с выделением
 */
function positionSendButton() {
    if (!selectionRange) return;

    try {
        const rect = selectionRange.getBoundingClientRect();
        const button = elements.sendButton;
        const buttonRect = button.getBoundingClientRect();

        // Позиционируем кнопку под выделением
        let top = rect.bottom + window.scrollY + 10;
        let left = rect.left + window.scrollX;

        // Проверяем, не выходит ли кнопка за границы экрана
        if (left + buttonRect.width > window.innerWidth) {
            left = window.innerWidth - buttonRect.width - 10;
        }

        if (top + buttonRect.height > window.innerHeight + window.scrollY) {
            top = rect.top + window.scrollY - buttonRect.height - 10;
        }

        button.style.top = `${top}px`;
        button.style.left = `${left}px`;
        button.style.position = 'absolute';
    } catch (error) {
        console.warn('Ошибка позиционирования кнопки:', error);
        // Fallback: фиксированная позиция
        elements.sendButton.style.position = 'fixed';
    }
}

/**
 * Обработчик клика по кнопке отправки
 */
async function handleSendClick() {
    if (!selectedText.trim()) {
        showStatus('Не выбран текст для отправки', 'error');
        return;
    }

    // Проверяем конфигурацию сервера
    const configValid = await isValidConfig();
    if (!configValid) {
        showStatus('Ошибка конфигурации сервера. Проверьте настройки бота.', 'error');
        return;
    }

    try {
        setLoadingState(true);
        showStatus('Отправка сообщения...', 'loading');

        const messageData = await prepareMessageData();
        await sendToTelegram(messageData);

        showStatus('Сообщение успешно отправлено!', 'success');
        clearSelection();

    } catch (error) {
        console.error('Ошибка отправки:', error);
        showStatus(`Ошибка отправки: ${error.message}`, 'error');
    } finally {
        setLoadingState(false);
    }
}

/**
 * Подготовка данных сообщения
 */
async function prepareMessageData() {
    const data = {
        text: selectedText,
        timestamp: new Date().toLocaleString('ru-RU'),
        url: elements.includeUrl.checked ? window.location.href : null
    };

    // Добавляем скриншот если включено
    if (elements.includeScreenshot.checked) {
        try {
            data.screenshot = await captureScreenshot();
        } catch (error) {
            console.warn('Не удалось создать скриншот:', error);
        }
    }

    return data;
}

/**
 * Создание скриншота страницы
 */
async function captureScreenshot() {
    return new Promise((resolve, reject) => {
        if (typeof html2canvas === 'undefined') {
            reject(new Error('html2canvas не загружен'));
            return;
        }

        html2canvas(document.body, {
            allowTaint: true,
            useCORS: true,
            scale: 0.8, // Уменьшаем качество для меньшего размера
            width: window.innerWidth,
            height: window.innerHeight
        }).then(canvas => {
            // Конвертируем canvas в blob
            canvas.toBlob(blob => {
                resolve(blob);
            }, 'image/png', 0.8);
        }).catch(reject);
    });
}

/**
 * Отправка данных в Telegram через сервер
 */
async function sendToTelegram(data) {
    const formData = new FormData();

    // Добавляем данные сообщения
    formData.append('text', data.text);
    formData.append('timestamp', data.timestamp);

    if (data.url) {
        formData.append('url', data.url);
    }

    if (data.screenshot) {
        // Отправка с изображением
        formData.append('screenshot', data.screenshot, 'screenshot.png');

        const response = await fetch('/api/send-with-image', {
            method: 'POST',
            body: formData
        });

        if (!response.ok) {
            const errorData = await response.json().catch(() => ({}));
            throw new Error(errorData.error || `HTTP ${response.status}: ${response.statusText}`);
        }

        const result = await response.json();
        if (!result.success) {
            throw new Error(result.error || 'Ошибка отправки с изображением');
        }

    } else {
        // Отправка только текста
        const response = await fetch('/api/send-message', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                text: data.text,
                url: data.url,
                timestamp: data.timestamp
            })
        });

        if (!response.ok) {
            const errorData = await response.json().catch(() => ({}));
            throw new Error(errorData.error || `HTTP ${response.status}: ${response.statusText}`);
        }

        const result = await response.json();
        if (!result.success) {
            throw new Error('Ошибка отправки сообщения');
        }
    }
}

/**
 * Проверка доступности сервера
 */
async function isValidConfig() {
    try {
        // Добавляем timestamp для предотвращения кэширования
        const timestamp = Date.now();
        const response = await fetch(`/api/health?t=${timestamp}`, {
            method: 'GET',
            headers: {
                'Cache-Control': 'no-cache',
                'Pragma': 'no-cache'
            },
            // Таймаут 5 секунд
            signal: AbortSignal.timeout(5000)
        });

        if (!response.ok) {
            console.warn(`Health check failed with status: ${response.status}`);
            return false;
        }

        const health = await response.json();
        console.log('Health check successful:', health.status);

        // Возвращаем true если сервер работает, независимо от конфигурации
        return health.status === 'ok' || health.status === 'warning';
    } catch (error) {
        console.warn('Не удалось проверить конфигурацию сервера:', error.message);
        return false;
    }
}

/**
 * Установка состояния загрузки
 */
function setLoadingState(loading) {
    const button = elements.sendButton;
    if (loading) {
        button.classList.add('loading');
        button.disabled = true;
    } else {
        button.classList.remove('loading');
        button.disabled = false;
    }
}

/**
 * Показать статусное сообщение
 */
function showStatus(message, type = 'info') {
    const status = elements.status;
    status.textContent = message;
    status.className = `status ${type}`;
    status.style.display = 'block';

    // Автоматически скрываем сообщение через 5 секунд (кроме ошибок)
    if (type !== 'error') {
        setTimeout(() => {
            status.style.display = 'none';
        }, 5000);
    }
}

/**
 * Очистка выделения
 */
function clearSelection() {
    const selection = window.getSelection();
    selection.removeAllRanges();
    selectedText = '';
    selectionRange = null;
    hideSendButton();
}


/**
 * Обработка изменения размера окна
 */
window.addEventListener('resize', () => {
    if (selectedText) {
        positionSendButton();
    }
});

/**
 * Обработка прокрутки страницы
 */
window.addEventListener('scroll', () => {
    if (selectedText) {
        positionSendButton();
    }
});

// Инициализация при загрузке страницы
document.addEventListener('DOMContentLoaded', init);
