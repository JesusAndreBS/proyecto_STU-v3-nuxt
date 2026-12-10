<script setup lang="ts">
import { ref } from 'vue'
import type { SignatureRecord } from '~/composables/useWacomSignature'

const records = ref<SignatureRecord[]>([])
const sendingId = ref<string | null>(null)

const addRecord = (record: SignatureRecord) => {
  records.value.unshift(record)
}

const removeRecord = (id: string) => {
  records.value = records.value.filter((item) => item.id !== id)
}

const sendToApi = async (record: SignatureRecord) => {
  sendingId.value = record.id
  try {
    await $fetch('http://localhost:8080/api/firmas', {
      method: 'POST',
      body: record
    })
    alert('Firma enviada correctamente al backend.')
  } catch (err: any) {
    console.error(err)
    const msg = err?.data?.message || err?.message || 'No se pudo conectar al backend'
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
      <WacomSignature @captured="addRecord" />

      <section v-if="records.length > 0" class="records-section">
        <h3>Firmas registradas ({{ records.length }})</h3>

        <div class="records-grid">
          <article v-for="item in records" :key="item.id" class="record-item">
            <img :src="item.imagenBase64" :alt="item.firmante" />
            <div class="record-body">
              <strong>{{ item.firmante }}</strong>
              <p class="reason">{{ item.motivo }} · Doc: {{ item.documento }}</p>
              <small>{{ item.fecha }} · {{ item.dispositivo }}</small>

              <div class="record-actions">
                <button
                  class="btn-api"
                  :disabled="sendingId === item.id"
                  @click="sendToApi(item)"
                >
                  {{ sendingId === item.id ? 'Enviando...' : 'Guardar en BD' }}
                </button>
                <button class="btn-del" @click="removeRecord(item.id)">Eliminar</button>
              </div>
            </div>
          </article>
        </div>
      </section>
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
</style>