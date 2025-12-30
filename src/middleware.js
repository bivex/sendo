/**
 * Copyright (c) 2025 Bivex
 *
 * Author: Bivex
 * Available for contact via email: support@b-b.top
 * For up-to-date contact information:
 * https://github.com/bivex
 *
 * Created: 2025-12-30T04:55:52
 * Last Updated: 2025-12-30T06:08:27
 *
 * Licensed under the MIT License.
 * Commercial licensing available upon request.
 */

/**
 * Middleware utilities for Telegram Text Sender
 */

const express = require('express');

/**
 * Request logging middleware
 */
function requestLogger(req, res, next) {
    const start = Date.now();
    const timestamp = new Date().toISOString();

    // Логируем входящий запрос
    console.log(`[${timestamp}] → ${req.method} ${req.path} - IP: ${req.ip}`);

    // Перехватываем завершение ответа для логирования
    res.on('finish', () => {
        const duration = Date.now() - start;
        const status = res.statusCode;
        const statusEmoji = status >= 200 && status < 300 ? '✅' :
                           status >= 300 && status < 400 ? '↪️' :
                           status >= 400 && status < 500 ? '⚠️' : '❌';

        console.log(`[${new Date().toISOString()}] ${statusEmoji} ${req.method} ${req.path} - ${status} - ${duration}ms`);
    });

    next();
}

/**
 * Error handling middleware
 */
function errorHandler(err, req, res, next) {
    const timestamp = new Date().toISOString();
    console.error(`[${timestamp}] 💥 Error:`, {
        message: err.message,
        stack: err.stack,
        url: req.url,
        method: req.method,
        ip: req.ip,
        userAgent: req.get('User-Agent')
    });

    // Не показывать детали ошибки в продакшене
    const isDevelopment = process.env.NODE_ENV === 'development';

    res.status(err.status || 500).json({
        error: 'Внутренняя ошибка сервера',
        message: isDevelopment ? err.message : 'Произошла непредвиденная ошибка',
        ...(isDevelopment && { stack: err.stack }),
        timestamp: new Date().toISOString()
    });
}

/**
 * 404 handler middleware
 */
function notFoundHandler(req, res) {
    res.status(404).json({
        error: 'Endpoint не найден',
        message: `Путь ${req.method} ${req.path} не существует`,
        available_endpoints: [
            'GET /api/health',
            'GET /api/bot-info',
            'POST /api/send-message',
            'POST /api/send-with-image',
            ...(process.env.NODE_ENV !== 'production' ? ['POST /api/test-send'] : [])
        ],
        timestamp: new Date().toISOString()
    });
}

/**
 * Security headers middleware
 */
function securityHeaders(req, res, next) {
    // Устанавливаем безопасные заголовки
    res.set({
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'X-XSS-Protection': '1; mode=block',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'Permissions-Policy': 'geolocation=(), microphone=(), camera=()'
    });

    // HSTS только для HTTPS
    if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
        res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    next();
}

/**
 * API versioning middleware
 */
function apiVersioning(req, res, next) {
    // Добавляем версию API в заголовки
    res.set('X-API-Version', '1.0.0');
    res.set('X-API-Environment', process.env.NODE_ENV || 'development');

    next();
}

module.exports = {
    requestLogger,
    errorHandler,
    notFoundHandler,
    securityHeaders,
    apiVersioning
};
