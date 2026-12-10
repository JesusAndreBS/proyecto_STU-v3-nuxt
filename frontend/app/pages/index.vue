<script setup lang="ts">
import { ref } from 'vue'
import type { CapturedSignaturePayload } from '~/composables/useWacomSignature'

const records = ref<CapturedSignaturePayload[]>([])
const sendingId = ref<string | null>(null)
const savedIds = ref<string[]>([])

const addRecord = (record: CapturedSignaturePayload) => {
  records.value.unshift(record)
}

const markSaved = (id: string) => {
  if (!savedIds.value.includes(id)) savedIds.value.push(id)
}

const removeRecord = (id: string) => {
  records.value = records.value.filter((item) => item.uuid !== id)
}

const sendToApi = async (record: CapturedSignaturePayload) => {
  sendingId.value = record.uuid
  try {
    await $fetch('http://localhost:8080/api/firmas', {
      method: 'POST',
      body: record
    })
    markSaved(record.uuid)
    alert('Firma enviada correctamente al backend.')
  } catch (err: any) {
    console.error(err)
    const msg =
      err?.data?.messages?.error ||
      err?.data?.message ||
      err?.message ||
      'No se pudo conectar al backend'
    alert(`No se pudo guardar: ${msg}`)
  } finally {
    sendingId.value = null
  }
}
</script>

<template>
  <div class="layout">
    <header class="navbar">
      <h1>Sistema de Firmas Digitales</h1>
      <span>Wacom STU-430 · Nuxt</span>
    </header>

    <main class="main-content">
      <WacomSignature @captured="addRecord" @saved="markSaved" />

      <section class="records-section">
        <h3>Apartado de Firmas ({{ records.length }})</h3>
        <p v-if="records.length === 0" class="records-empty">
          Aún no hay firmas capturadas en esta sesión.
        </p>

        <div class="records-grid">
          <article v-for="item in records" :key="item.uuid" class="record-item">
            <img :src="item.imagen_base64" :alt="item.nombre_firmante" />
            <div class="record-body">
              <strong>{{ item.nombre_firmante }}</strong>
              <p class="reason">{{ item.razon }} · DNI: {{ item.dni }}</p>
              <small>{{ item.fecha_firma }} · {{ item.dispositivo_info }}</small>

              <div class="record-actions">
                <button
                  class="btn-api"
                  :disabled="sendingId === item.uuid || savedIds.includes(item.uuid)"
                  @click="sendToApi(item)"
                >
                  {{
                    savedIds.includes(item.uuid)
                      ? 'Guardado ✓'
                      : sendingId === item.uuid
                        ? 'Enviando...'
                        : 'Guardar en BD'
                  }}
                </button>
                <button class="btn-del" @click="removeRecord(item.uuid)">Eliminar</button>
              </div>
            </div>
          </article>
        </div>
      </section>

      <footer class="docs-footer">
        <a href="/documentacion/index.html" target="_blank" rel="noopener">Documentacion</a>
      </footer>
    </main>
  </div>
</template>

<style scoped>
.layout {
  min-height: 100vh;
  background: #f1f5f9;
  font-family: system-ui, -apple-system, sans-serif;
  color: #0f172a;
}
.navbar {
  background: #0f172a;
  color: #fff;
  padding: 1rem 2rem;
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.navbar h1 {
  margin: 0;
  font-size: 1.2rem;
}
.navbar span {
  font-size: 0.85rem;
  color: #94a3b8;
}
.main-content {
  max-width: 860px;
  margin: 0 auto;
  padding: 2rem 1rem;
}
.records-section {
  margin-top: 2rem;
}
.records-empty {
  color: #64748b;
  font-size: 0.88rem;
}
.records-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 1rem;
}
.record-item {
  background: #fff;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.record-item img {
  width: 100%;
  height: 115px;
  object-fit: contain;
  background: #fff;
  border-bottom: 1px solid #e2e8f0;
}
.record-body {
  padding: 0.85rem;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.reason {
  margin: 0;
  font-size: 0.85rem;
  color: #334155;
}
.record-body small {
  color: #64748b;
  font-size: 0.78rem;
}
.record-actions {
  display: flex;
  gap: 0.5rem;
  margin-top: 0.6rem;
}
.btn-api {
  flex: 1;
  background: #16a34a;
  color: #fff;
  border: none;
  padding: 6px 10px;
  border-radius: 6px;
  font-size: 0.82rem;
  font-weight: 600;
  cursor: pointer;
}
.btn-del {
  background: #fee2e2;
  color: #991b1b;
  border: none;
  padding: 6px 10px;
  border-radius: 6px;
  font-size: 0.82rem;
  cursor: pointer;
}
.docs-footer {
  margin-top: 2.5rem;
  padding-top: 1rem;
  border-top: 1px solid #e2e8f0;
  text-align: center;
}
.docs-footer a {
  color: #2563eb;
  font-weight: 600;
  text-decoration: none;
}
.docs-footer a:hover {
  text-decoration: underline;
}
</style>