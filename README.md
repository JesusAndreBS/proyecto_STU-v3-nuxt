# STU - Sistema de Firmas Digitales Wacom STU-430

Sistema para capturar, encriptar, almacenar y verificar firmas digitales biométricas
utilizando una tableta Wacom STU-430, CodeIgniter 4 (backend), Nuxt 3 (frontend) y MySQL.

## Estructura del proyecto

```
proyecto_STU/
├── docker-compose.yml              # Orquestación de servicios Docker
├── database/
│   └── init.sql                    # Esquema inicial de la base de datos
├── backend/                        # API REST con CodeIgniter 4
│   ├── app/
│   │   ├── Config/
│   │   │   ├── Database.php        # Configuración de conexión MySQL
│   │   │   ├── Routes.php          # Rutas de la API
│   │   │   └── Cors.php            # Configuración CORS
│   │   ├── Controllers/Api/
│   │   │   └── FirmasController.php # Endpoints de firmas
│   │   └── Models/
│   │       └── FirmaModel.php      # Modelo de firmas_digitales
│   ├── .env                        # Variables de entorno del backend
│   ├── composer.json
│   ├── Dockerfile
│   └── public/
├── frontend/                       # SPA con Nuxt 3 + Vue 3
│   ├── app/
│   │   ├── composables/
│   │   │   └── useWacomSignature.ts # Lógica del SDK Wacom
│   │   ├── components/
│   │   │   └── WacomSignature.client.vue
│   │   └── pages/
│   │       └── index.vue           # Página principal
│   ├── .env                        # Variables de entorno del frontend
│   ├── nuxt.config.ts
│   └── package.json
└── README.md
```

## Requisitos previos

- Docker y Docker Compose instalados
- Node.js 18+ y npm (para desarrollo del frontend sin Docker)
- PHP 8.2+ y Composer (para desarrollo del backend sin Docker)
- Tableta Wacom STU-430 (opcional; existe modo simulación con mouse)

## Levantar el entorno con Docker

Desde la raíz del proyecto:

```bash
docker-compose up -d
docker-compose restart backend_ci4
```

Esto levanta dos servicios:

| Servicio | Puerto | Descripción |
|----------|--------|-------------|
| `db_firmas` (MySQL 8) | 3306 | Base de datos `firmas_wacom_db` |
| `backend_ci4` (CodeIgniter 4) | 8080 | API REST |

El frontend se ejecuta por separado (ver sección Frontend).

### Verificar que los contenedores estén activos

```bash
docker-compose ps
```

### Ver logs del backend

```bash
docker-compose logs -f backend_ci4
```

### Ver logs de la base de datos

```bash
docker-compose logs -f db_firmas
```

## Base de datos

El archivo `database/init.sql` se ejecuta automáticamente al iniciar el contenedor MySQL y crea:

- Base de datos: `firmas_wacom_db`
- Tabla: `firmas_digitales`

### Esquema de la tabla `firmas_digitales`

| Campo | Tipo | Descripción |
|-------|------|-------------|
| `id` | INT PK AI | Identificador único |
| `uuid` | VARCHAR(36) | UUID único de la firma |
| `nombre_firmante` | VARCHAR(150) | Nombre de quien firma |
| `dni` | VARCHAR(20) | Documento de identidad |
| `razon` | VARCHAR(255) | Motivo de la firma |
| `fecha_firma` | VARCHAR(100) | Fecha y hora de captura |
| `dispositivo_info` | VARCHAR(150) | Info del dispositivo (modelo/serial) |
| `codigo_encriptado` | LONGTEXT | Código biométrico encriptado |
| `imagen_base64` | LONGTEXT | Imagen PNG de la firma en Base64 |
| `hash_integridad` | VARCHAR(64) | Sello SHA-256 de integridad |
| `created_at` | TIMESTAMP | Fecha de inserción automática |

## Backend (CodeIgniter 4)

### Configuración

Edita `backend/.env` si necesitas ajustar credenciales de base de datos:

```env
CI_ENVIRONMENT = development
database.default.hostname = db_firmas
database.default.database = firmas_wacom_db
database.default.username = wacom_user
database.default.password = wacom_password
database.default.DBDriver = MySQLi
database.default.port = 3306
```

### Endpoints de la API

Base URL: `http://localhost:8080/api`

| Método | Endpoint | Descripción | Cuerpo (JSON) |
|--------|----------|-------------|---------------|
| GET | `/firmas` | Listar todas las firmas | — |
| POST | `/firmas` | Guardar una firma | `{ nombre_firmante, dni, razon, fecha_firma, dispositivo_info, codigo_encriptado, imagen_base64, uuid? }` |
| POST | `/firmas/verificar` | Verificar integridad de un código | `{ codigo_encriptado }` |

### Ejemplo: guardar una firma

```bash
curl -X POST http://localhost:8080/api/firmas \
  -H "Content-Type: application/json" \
  -d '{
    "nombre_firmante": "Juan Pérez",
    "dni": "12345678",
    "razon": "Document approval",
    "fecha_firma": "2026-01-15 10:30:00",
    "dispositivo_info": "Wacom STU-430 (USB)",
    "codigo_encriptado": "BASE64_ENCRIPTADO...",
    "imagen_base64": "data:image/png;base64,iVBORw0..."
  }'
```

Respuesta exitosa:

```json
{
  "status": "ok",
  "message": "Firma digital encriptada almacenada en MySQL",
  "hash": "sha256...",
  "id": 1
}
```

### Ejemplo: verificar una firma

```bash
curl -X POST http://localhost:8080/api/firmas/verificar \
  -H "Content-Type: application/json" \
  -d '{ "codigo_encriptado": "BASE64_ENCRIPTADO..." }'
```

Respuesta:

```json
{
  "integro": true,
  "firma": { ... }
}
```

### CORS

El filtro CORS está activo globalmente en `app/Config/Filters.php` y permite orígenes como `http://localhost:3000` (Nuxt en desarrollo). Si cambias el puerto del frontend, actualiza `allowedOrigins` en `backend/app/Config/Cors.php`.

## Frontend (Nuxt 3)

### Instalar dependencias

```bash
cd frontend
npm install
```

### Variables de entorno

Edita `frontend/.env`:

```env
NUXT_PUBLIC_WACOM_LICENSE_KEY=tu_clave_de_licencia
NUXT_PUBLIC_WACOM_LICENSE_SECRET=tu_secreto_de_licencia
NUXT_PUBLIC_WACOM_CRYPT_PASS=tu_contraseña_de_cifrado
```

### Ejecutar en desarrollo

```bash
cd frontend
npm run dev
```

El frontend estará disponible en `http://localhost:3000`.

### Modos de captura

El componente `WacomSignature.client.vue` ofrece dos botones:

1. **Capturar en Wacom STU-430** — Usa la tableta física vía WebHID/WebUSB. Requiere la tableta conectada y el SDK Wacom cargado.
2. **Probar en Pantalla (Mouse)** — Modo simulación para probar sin tableta física. Genera un código encriptado simulado con hash SHA-256.

### Flujo de uso

1. Ingresa Nombre completo y DNI.
2. Opcionalmente ajusta la Razón/motivo.
3. Captura la firma (STU real o simulación con mouse).
4. El sistema envía automáticamente los datos al backend (`POST /api/firmas`).
5. En la lista de firmas, usa "Guardar en BD" para reenviar si falló el envío automático.
6. Usa "Desencriptar Firma Digital" para validar integridad de un código encriptado.

## Variables de entorno del backend (.env)

| Variable | Valor por defecto | Descripción |
|----------|-------------------|-------------|
| `CI_ENVIRONMENT` | `development` | Entorno de CodeIgniter |
| `database.default.hostname` | `db_firmas` | Host de MySQL |
| `database.default.database` | `firmas_wacom_db` | Nombre de la BD |
| `database.default.username` | `wacom_user` | Usuario MySQL |
| `database.default.password` | `wacom_password` | Contraseña MySQL |
| `database.default.DBDriver` | `MySQLi` | Driver de base de datos |
| `database.default.port` | `3306` | Puerto MySQL |

## Variables de entorno del frontend (.env)

| Variable | Descripción |
|----------|-------------|
| `NUXT_PUBLIC_WACOM_LICENSE_KEY` | Clave pública de licencia Wacom |
| `NUXT_PUBLIC_WACOM_LICENSE_SECRET` | Secreto de licencia Wacom |
| `NUXT_PUBLIC_WACOM_CRYPT_PASS` | Contraseña de cifrado AES para el SDK |

## Comandos útiles

### Docker

```bash
# Levantar todo
docker-compose up -d

# Detener
docker-compose down

# Reconstruir el backend
docker-compose build backend_ci4

# Ver logs en tiempo real
docker-compose logs -f

# Ejecutar comandos dentro del contenedor del backend
docker exec -it stu_ci4_api bash
```

### Backend (sin Docker)

```bash
cd backend
composer install
php spark serve
```

### Frontend (sin Docker)

```bash
cd frontend
npm install
npm run dev
npm run build      # Producción
npm run preview    # Previsualizar build de producción
```

## Solución de problemas

| Problema | Posible causa | Solución |
|----------|---------------|----------|
| No se guarda en la BD | MySQL no iniciado o credenciales incorrectas | Verifica `docker-compose ps` y los logs de `db_firmas` |
| Error de CORS | Origen del frontend no permitido | Agrega el puerto del frontend a `allowedOrigins` en `Cors.php` |
| La tableta no se detecta | WebHID no permitido o tableta desconectada | Conecta la STU-430 y acepta el permiso USB en el navegador |
| Error 500 al guardar | Excepción de base de datos no capturada | Revisa `docker-compose logs backend_ci4` para ver el mensaje de MySQL |
| `uuid` duplicado | Se intenta insertar el mismo UUID dos veces | El modelo genera `uniqid` si no se envía UUID |

## Seguridad

- Las firmas se almacenan con un sello SHA-256 (`hash_integridad`) para detectar alteraciones.
- El endpoint `/verificar` recalcula el hash y lo compara con `hash_equals` (comparación en tiempo constante).
- CORS restringe los orígenes permitidos; ajústalo para producción.
- No expongas las credenciales de MySQL ni las claves de licencia Wacom en repositorios públicos.

## Licencia

MIT