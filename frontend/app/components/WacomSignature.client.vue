<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'
import type {
  CapturedSignaturePayload,
  DecryptedSignatureResult
} from '~/composables/useWacomSignature'

const emit = defineEmits<{
  captured: [CapturedSignaturePayload]
  saved: [string]
}>()

const {
  status,
  isReady,
  isCapturing,
  needsFirstPermission,
  errorMessage,
  deviceInfo,
  initSdk,
  authorizeFirstTimeUSB,
  captureWithSTU,
  captureWithMouseSimulation,
  decryptSignatureCode
} = useWacomSignature()

// Formulario de captura
const nombre = ref('')
const dni = ref('')
const razon = ref('Document approval')

// Estado de resultado y modales
const showAboutModal = ref(false)
const lastCaptured = ref<any>(null)
const savingToDb = ref(false)
const dbSaveMessage = ref<string | null>(null)

// Sección de Desencriptar
const encryptedInput = ref<string>('')
const decryptedData = ref<DecryptedSignatureResult | null>(null)
const decryptError = ref<string | null>(null)

// Muestra el stack completo de errores no capturados (SDK Wacom) en la caja roja
const formatError = (err: any) => {
  if (!err) return 'Error desconocido'
  const stack = typeof err.stack === 'string'
    ? err.stack.split('\n').slice(0, 15).join('\n')
    : ''
  return `${err.name || 'Error'}: ${err.message || String(err)}\n${stack}`
}
const onWindowError = (e: ErrorEvent) => {
  if (e.error) errorMessage.value = formatError(e.error)
}
const onUnhandledRejection = (e: PromiseRejectionEvent) => {
  errorMessage.value = formatError(e.reason)
}

onMounted(async () => {
  window.addEventListener('error', onWindowError)
  window.addEventListener('unhandledrejection', onUnhandledRejection)
  await initSdk()
})

onBeforeUnmount(() => {
  window.removeEventListener('error', onWindowError)
  window.removeEventListener('unhandledrejection', onUnhandledRejection)
})

// BOTÓN 1: Exclusivo para la Wacom STU-430 física real (NO usa simulación)
const handleCaptureSTU = async () => {
  if (!nombre.value.trim() || !dni.value.trim()) {
    alert('Por favor ingresa Nombre completo y DNI antes de firmar.')
    return
  }

  dbSaveMessage.value = null
  const result = await captureWithSTU({
    nombre: nombre.value.trim(),
    dni: dni.value.trim(),
    razon: razon.value.trim() || 'Document approval'
  })

  if (result) {
    lastCaptured.value = result
    encryptedInput.value = result.codigo_encriptado
    emit('captured', result)
    await saveSignatureToBackend(result)
  }
}

// ============================================================================
// [SIMULACION_WACOM_INICIO] - BOTÓN 2: Exclusivo para Probar en Pantalla (Mouse)
// Borrar esta función y su botón cuando ya no necesites probar sin tableta
// ============================================================================
const handleCaptureMouseSimulation = async () => {
  if (!nombre.value.trim() || !dni.value.trim()) {
    alert('Por favor ingresa Nombre completo y DNI antes de firmar.')
    return
  }

  dbSaveMessage.value = null
  const result = await captureWithMouseSimulation({
    nombre: nombre.value.trim(),
    dni: dni.value.trim(),
    razon: razon.value.trim() || 'Document approval'
  })

  if (result) {
    lastCaptured.value = result
    encryptedInput.value = result.codigo_encriptado
    emit('captured', result)
    await saveSignatureToBackend(result)
  }
}
// ============================================================================
// [SIMULACION_WACOM_FIN]
// ============================================================================

const saveSignatureToBackend = async (payload: any) => {
  savingToDb.value = true
  try {
    const res: any = await $fetch('http://localhost:8080/api/firmas', {
      method: 'POST',
      body: payload
    })
    dbSaveMessage.value = `Guardado en MySQL (ID #${res.id}) · Sello SHA-256: ${String(res.hash || '').slice(0, 16)}...`
    emit('saved', payload.uuid)
  } catch (err: any) {
    console.error('Error guardando en CodeIgniter 4:', err)
    const backendMsg =
      err?.data?.messages?.error ||
      err?.data?.message ||
      err?.message ||
      'Error de red o CORS'
    dbSaveMessage.value = `Error al guardar: ${backendMsg}`
  } finally {
    savingToDb.value = false
  }
}

const handleDecrypt = async () => {
  decryptError.value = null
  decryptedData.value = null

  const rawValue = encryptedInput.value
  const code = typeof rawValue === 'string' ? rawValue.trim() : String(rawValue ?? '').trim()

  if (!code) {
    decryptError.value = 'Pega un código encriptado para desencriptar.'
    return
  }

  // 1. Desencriptamos criptográficamente con el SDK de Wacom (o simulación)
  const localDecrypted = await decryptSignatureCode(code)
  if (!localDecrypted) {
    decryptError.value =
      'No se pudo leer el código: puede estar incompleto o alterado. Copia el código completo con el botón "Copiar Código Único" y vuelve a intentar.'
    return
  }

  // 2. También validamos contra el backend CodeIgniter 4 / MySQL:
  //    si el registro de la BD fue alterado (nombre, dni, código), el hash guardado ya no coincide
  let integro = localDecrypted.integro
  try {
    const backend: any = await $fetch('http://localhost:8080/api/firmas/verificar', {
      method: 'POST',
      body: { codigo_encriptado: code }
    })
    if (backend && backend.integro === false) integro = false
  } catch {
    // Backend apagado o código no registrado en BD: se mantiene la verificación local del SDK
  }

  decryptedData.value = { ...localDecrypted, integro }
}

const copyEncryptedCode = async () => {
  if (!lastCaptured.value?.codigo_encriptado) return
  await navigator.clipboard.writeText(lastCaptured.value.codigo_encriptado)
  alert('Código biométrico encriptado copiado al portapapeles.')
}

const downloadPng = (base64: string, fileName: string) => {
  const link = document.createElement('a')
  link.href = base64
  link.download = `${fileName.replace(/\s+/g, '_')}.png`
  link.click()
}
</script>

<template>
  <div class="workspace">
    <!-- BARRA DE ESTADO Y BOTÓN "ACERCA DE" -->
    <div class="device-bar">
      <div class="device-status">
        <span class="dot" :class="{ online: deviceInfo.conectado }"></span>
        <div>
          <strong>{{ status }}</strong>
          <small v-if="deviceInfo.conectado"> · {{ deviceInfo.modelo }} ({{ deviceInfo.serial }})</small>
        </div>
      </div>

      <div class="device-actions">
        <button
          v-if="needsFirstPermission"
          class="btn-warning"
          @click="authorizeFirstTimeUSB"
        >
          Vincular USB (1ra vez)
        </button>

        <button class="btn-about" @click="showAboutModal = true">
          Acerca de
        </button>
      </div>
    </div>

    <div v-if="errorMessage" class="alert-danger">{{ errorMessage }}</div>

    <!-- GRID PRINCIPAL: CAPTURA A LA IZQUIERDA | DESENCRIPTAR A LA DERECHA -->
    <div class="main-grid">
      <!-- TARJETA 1: CAPTURA DE FIRMA -->
      <section class="card">
        <h3>1. Captura de Firma Biométrica</h3>
        <p class="hint">Los datos se incrustan y encriptan dentro del trazo de la Wacom STU-430.</p>

        <div class="form-group">
          <label>Nombre completo del firmante *</label>
          <input v-model="nombre" type="text" placeholder="Ej. Luis Lavado" :disabled="isCapturing" />
        </div>

        <div class="form-row">
          <div class="form-group">
            <label>DNI *</label>
            <input v-model="dni" type="text" maxlength="12" placeholder="Ej. 72458910" :disabled="isCapturing" />
          </div>

          <div class="form-group">
            <label>Razón / Motivo</label>
            <input v-model="razon" type="text" placeholder="Document approval" :disabled="isCapturing" />
          </div>
        </div>

        <div class="btn-group">
          <!-- BOTÓN 1: SOLO WACOM STU-430 REAL -->
          <button
            class="btn-primary"
            :disabled="!isReady || isCapturing || !deviceInfo.conectado"
            @click="handleCaptureSTU"
          >
            {{ deviceInfo.conectado ? 'Capturar en Wacom STU-430' : 'Esperando Wacom STU-430...' }}
          </button>

          <!-- [SIMULACION_WACOM_INICIO] - BOTÓN 2: SOLO PRUEBA EN PANTALLA / MOUSE -->
          <button
            class="btn-secondary"
            :disabled="!isReady || isCapturing"
            @click="handleCaptureMouseSimulation"
          >
            Probar en Pantalla (Mouse)
          </button>
          <!-- [SIMULACION_WACOM_FIN] -->
        </div>

        <!-- VISTA PREVIA ESTILO VENTANA WACOM -->
        <div v-if="lastCaptured" class="wacom-preview-box">
          <div class="wacom-window-bar">
            <span>Captura de la firma · Encriptada</span>
            <button class="btn-copy" @click="copyEncryptedCode">Copiar Código Único</button>
          </div>

          <div class="wacom-canvas-replica">
            <div class="replica-reason">{{ lastCaptured.razon }}</div>
            <img :src="lastCaptured.imagen_base64" alt="Firma capturada" />
            <div class="replica-footer">
              <span class="lock-icon" title="Firma encriptada biométricamente">🔒</span>
              <div class="replica-meta">
                <div>....................................................................</div>
                <div>{{ lastCaptured.nombre_firmante }} - DNI: {{ lastCaptured.dni }}</div>
                <div>{{ lastCaptured.fecha_firma }}</div>
              </div>
            </div>
          </div>

          <p v-if="dbSaveMessage" class="db-badge">{{ dbSaveMessage }}</p>
        </div>
      </section>

      <!-- TARJETA 2: DESENCRIPTAR Y VERIFICAR FIRMA ÚNICA -->
      <section class="card">
        <h3>2. Desencriptar y Verificar Código</h3>
        <p class="hint">
          Pega el código encriptado único generado por Wacom para extraer su contenido original y validar que no fue modificado.
        </p>

        <div class="form-group">
          <label>Código Biométrico Encriptado (Base64)</label>
          <textarea
            v-model="encryptedInput"
            rows="5"
            placeholder="Pega aquí el código encriptado de la firma..."
          ></textarea>
        </div>

        <button class="btn-decrypt" :disabled="!isReady" @click="handleDecrypt">
          🔓 Desencriptar Firma Digital
        </button>

        <div v-if="decryptError" class="alert-danger" style="margin-top: 1rem;">
          {{ decryptError }}
        </div>

        <div v-if="decryptedData" class="decrypted-result">
          <div class="integrity-pill" :class="{ valid: decryptedData.integro }">
            {{ decryptedData.integro ? '✔ Firma Auténtica e Íntegra (Sin modificaciones)' : '⚠ Firma no íntegra: el código o el registro de la BD fue modificado' }}
          </div>

          <ul class="data-list">
            <li><strong>Nombre:</strong> {{ decryptedData.nombre }}</li>
            <li><strong>DNI:</strong> {{ decryptedData.dni }}</li>
            <li><strong>Razón:</strong> {{ decryptedData.razon }}</li>
            <li><strong>Fecha:</strong> {{ decryptedData.fecha }}</li>
          </ul>

          <div v-if="decryptedData.imagenBase64" class="decrypted-img-box">
            <img :src="decryptedData.imagenBase64" alt="Firma desencriptada" />
            <button
              class="btn-download"
              @click="downloadPng(decryptedData.imagenBase64, `firma_${decryptedData.dni}`)"
            >
              ⬇ Descargar Imagen PNG
            </button>
          </div>
        </div>
      </section>
    </div>

    <!-- MODAL "ACERCA DE" (INFORMACIÓN DEL HARDWARE WACOM STU) -->
    <div v-if="showAboutModal" class="modal-backdrop" @click.self="showAboutModal = false">
      <div class="modal-card">
        <div class="modal-header">
          <h3>Acerca de — Dispositivo Wacom STU</h3>
          <button class="close-btn" @click="showAboutModal = false">✕</button>
        </div>
        <div class="modal-body">
          <table class="info-table">
            <tbody>
              <tr>
                <td><strong>Estado USB:</strong></td>
                <td>{{ deviceInfo.conectado ? 'Conectado automáticamente' : 'Desconectado' }}</td>
              </tr>
              <tr>
                <td><strong>Modelo:</strong></td>
                <td>{{ deviceInfo.modelo }}</td>
              </tr>
              <tr>
                <td><strong>Número de Serie:</strong></td>
                <td>{{ deviceInfo.serial }}</td>
              </tr>
              <tr>
                <td><strong>Versión Firmware:</strong></td>
                <td>{{ deviceInfo.firmware }}</td>
              </tr>
              <tr>
                <td><strong>Pantalla LCD:</strong></td>
                <td>{{ deviceInfo.resolucionPantalla }}</td>
              </tr>
              <tr>
                <td><strong>Área Digitalizadora:</strong></td>
                <td>{{ deviceInfo.areaFirma }}</td>
              </tr>
              <tr>
                <td><strong>Motor SDK:</strong></td>
                <td>Wacom Ink SDK for Signatures (WebAssembly + WebHID)</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.workspace {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}
.device-bar {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 0.9rem 1.25rem;
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 1rem;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.03);
}
.device-status {
  display: flex;
  align-items: center;
  gap: 0.65rem;
}
.dot {
  width: 11px;
  height: 11px;
  border-radius: 50%;
  background: #f59e0b;
}
.dot.online {
  background: #10b981;
  box-shadow: 0 0 8px #10b981;
}
.device-actions {
  display: flex;
  gap: 0.6rem;
}
.btn-about {
  background: #0ea5e9;
  color: #fff;
  border: none;
  padding: 0.5rem 1rem;
  border-radius: 6px;
  font-weight: 600;
  cursor: pointer;
}
.btn-warning {
  background: #f59e0b;
  color: #fff;
  border: none;
  padding: 0.5rem 1rem;
  border-radius: 6px;
  font-weight: 600;
  cursor: pointer;
}
.main-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1.5rem;
}
@media (max-width: 820px) {
  .main-grid {
    grid-template-columns: 1fr;
  }
}
.card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 1.5rem;
  box-shadow: 0 4px 12px rgba(15, 23, 42, 0.04);
}
.card h3 {
  margin: 0 0 0.35rem;
  color: #0f172a;
}
.hint {
  margin: 0 0 1.2rem;
  font-size: 0.85rem;
  color: #64748b;
}
.form-row {
  display: grid;
  grid-template-columns: 1fr 1.4fr;
  gap: 0.85rem;
}
.form-group {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  margin-bottom: 1rem;
}
.form-group label {
  font-size: 0.83rem;
  font-weight: 600;
  color: #334155;
}
.form-group input,
.form-group textarea {
  padding: 0.6rem 0.75rem;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  font-size: 0.92rem;
  font-family: inherit;
}
.btn-group {
  display: flex;
  gap: 0.75rem;
  flex-wrap: wrap;
}
.btn-primary {
  background: #2563eb;
  color: #fff;
  border: none;
  padding: 0.7rem 1.15rem;
  border-radius: 8px;
  font-weight: 600;
  cursor: pointer;
}
.btn-secondary {
  background: #475569;
  color: #fff;
  border: none;
  padding: 0.7rem 1.15rem;
  border-radius: 8px;
  font-weight: 600;
  cursor: pointer;
}
.btn-decrypt {
  width: 100%;
  background: #0f172a;
  color: #fff;
  border: none;
  padding: 0.75rem;
  border-radius: 8px;
  font-weight: 600;
  cursor: pointer;
}
.wacom-preview-box {
  margin-top: 1.5rem;
  border: 1px solid #94a3b8;
  border-radius: 8px;
  overflow: hidden;
}
.wacom-window-bar {
  background: #e2e8f0;
  padding: 6px 12px;
  font-size: 0.8rem;
  font-weight: 600;
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.btn-copy {
  background: #2563eb;
  color: #fff;
  border: none;
  padding: 3px 8px;
  border-radius: 4px;
  font-size: 0.75rem;
  cursor: pointer;
}
.wacom-canvas-replica {
  background: #fff;
  padding: 10px 14px;
  position: relative;
}
.replica-reason {
  font-size: 0.78rem;
  color: #475569;
  margin-bottom: 4px;
}
.wacom-canvas-replica img {
  display: block;
  margin: 0 auto;
  max-height: 120px;
}
.replica-footer {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  margin-top: 4px;
}
.lock-icon {
  font-size: 1.1rem;
}
.replica-meta {
  text-align: right;
  font-size: 0.75rem;
  color: #1e293b;
  font-family: monospace;
}
.db-badge {
  margin: 0;
  padding: 8px 12px;
  background: #ecfdf5;
  color: #065f46;
  font-size: 0.8rem;
  border-top: 1px solid #a7f3d0;
}
.decrypted-result {
  margin-top: 1.25rem;
  padding: 1rem;
  background: #f8fafc;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
}
.integrity-pill {
  background: #fef3c7;
  color: #92400e;
  padding: 5px 10px;
  border-radius: 6px;
  font-size: 0.82rem;
  font-weight: 700;
  margin-bottom: 0.75rem;
}
.integrity-pill.valid {
  background: #dcfce7;
  color: #166534;
}
.data-list {
  list-style: none;
  padding: 0;
  margin: 0 0 1rem;
  font-size: 0.88rem;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.decrypted-img-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.75rem;
  background: #fff;
  padding: 0.75rem;
  border: 1px dashed #94a3b8;
  border-radius: 6px;
}
.decrypted-img-box img {
  max-width: 100%;
  max-height: 130px;
}
.btn-download {
  background: #16a34a;
  color: #fff;
  border: none;
  padding: 0.55rem 1rem;
  border-radius: 6px;
  font-weight: 600;
  cursor: pointer;
}
.alert-danger {
  background: #fee2e2;
  color: #991b1b;
  padding: 0.7rem 1rem;
  border-radius: 8px;
  font-size: 0.85rem;
  white-space: pre-wrap;
  word-break: break-word;
  font-family: ui-monospace, monospace;
}
.modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.55);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 999;
}
.modal-card {
  background: #fff;
  width: 90%;
  max-width: 460px;
  border-radius: 12px;
  overflow: hidden;
  box-shadow: 0 10px 25px rgba(0, 0, 0, 0.2);
}
.modal-header {
  background: #0f172a;
  color: #fff;
  padding: 0.9rem 1.2rem;
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.modal-header h3 {
  margin: 0;
  font-size: 1rem;
}
.close-btn {
  background: transparent;
  border: none;
  color: #fff;
  font-size: 1.1rem;
  cursor: pointer;
}
.modal-body {
  padding: 1.2rem;
}
.info-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.88rem;
}
.info-table td {
  padding: 8px 6px;
  border-bottom: 1px solid #e2e8f0;
}
</style>