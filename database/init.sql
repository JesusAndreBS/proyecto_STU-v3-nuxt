CREATE DATABASE IF NOT EXISTS firmas_wacom_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE firmas_wacom_db;

CREATE TABLE IF NOT EXISTS firmas_digitales (
    id INT AUTO_INCREMENT PRIMARY KEY,
    uuid VARCHAR(36) NOT NULL UNIQUE,
    nombre_firmante VARCHAR(150) NOT NULL,
    dni VARCHAR(20) NOT NULL,
    razon VARCHAR(255) NOT NULL,
    fecha_firma VARCHAR(100) NOT NULL,
    dispositivo_info VARCHAR(150) NOT NULL,
    codigo_encriptado LONGTEXT NOT NULL,
    imagen_base64 LONGTEXT NOT NULL,
    hash_integridad VARCHAR(64) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);