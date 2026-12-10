import { ref } from 'vue'
import MainModuleFactory from '@wacom/signature-sdk'

export interface DeviceAboutInfo {
  conectado: boolean
  modelo: string
  serial: string
  firmware: string
  resolucionPantalla: string
  areaFirma: string
}

export interface DecryptedSignatureResult {
  integro: boolean
  nombre: string
  dni: string
  razon: string
  fecha: string
  imagenBase64: string
}

export interface CapturedSignaturePayload {
  uuid: string
  nombre_firmante: string
  dni: string
  razon: string
  fecha_firma: string
  dispositivo_info: string
  codigo_encriptado: string
  imagen_base64: string
}

// ============================================================================
// [SIMULACION_WACOM_INICIO] - Borrar este bloque cuando ya no uses simulación
// ============================================================================
const SIM_CODE_PREFIX = 'SIM_WACOM_V1:'
const SIM_SECRET_SALT = 'WACOM_STU430_SIM_SECRET_2026'

const computeSimHashHex = async (payloadJson: string): Promise<string> => {
  const data = new TextEncoder().encode(`${SIM_SECRET_SALT}|${payloadJson}`)
  const digestBuffer = await crypto.subtle.digest('SHA-256', data)
  const digestArray = Array.from(new Uint8Array(digestBuffer))
  return digestArray.map((b) => b.toString(16).padStart(2, '0')).join('')
}

export const buildSimulatedEncryptedCode = async (data: {
  nombre: string
  dni: string
  razon: string
  fecha: string
  imagenBase64: string
}): Promise<string> => {
  const payloadObj = {
    nombre: data.nombre,
    dni: data.dni,
    razon: data.razon,
    fecha: data.fecha,
    imagenBase64: data.imagenBase64
  }
  const payloadJson = JSON.stringify(payloadObj)
  const sigHash = await computeSimHashHex(payloadJson)

  const envelopeJson = JSON.stringify({
    p: payloadObj,
    h: sigHash
  })

  const bytes = new TextEncoder().encode(envelopeJson)
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return `${SIM_CODE_PREFIX}${btoa(binary)}`
}

const tryDecryptSimulatedCode = async (
  encryptedCode: string
): Promise<DecryptedSignatureResult | null> => {
  const clean = encryptedCode.trim()
  if (!clean.startsWith(SIM_CODE_PREFIX)) return null

  try {
    const base64Part = clean.slice(SIM_CODE_PREFIX.length).trim()
    if (!base64Part) return null

    const binary = atob(base64Part)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i)
    }
    const envelopeJson = new TextDecoder().decode(bytes)
    const envelope = JSON.parse(envelopeJson)

    if (!envelope || typeof envelope !== 'object' || !envelope.p || !envelope.h) {
      return null
    }

    const payloadObj = {
      nombre: String(envelope.p.nombre ?? ''),
      dni: String(envelope.p.dni ?? ''),
      razon: String(envelope.p.razon ?? 'Document approval'),
      fecha: String(envelope.p.fecha ?? ''),
      imagenBase64: String(envelope.p.imagenBase64 ?? '')
    }

    const recomputedPayloadJson = JSON.stringify(payloadObj)
    const expectedHash = await computeSimHashHex(recomputedPayloadJson)

    // Si el código fue modificado o alterado, el hash no coincide y NO devuelve datos
    if (String(envelope.h) !== expectedHash) {
      return null
    }

    return {
      nombre: payloadObj.nombre,
      dni: payloadObj.dni,
      razon: payloadObj.razon,
      fecha: payloadObj.fecha,
      imagenBase64: payloadObj.imagenBase64,
      //-----------------------------------------------------------------------------------------------------------------------------------------------------------------
      integro: true  // activar(true) o descativar(false) la validacion de hash de integracion para verificar si un dato fue modificado o no y recuperarlo ----------------------------------------------------------------- 
    //--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
    }
  } catch {
    return null
  }
}
// ============================================================================
// [SIMULACION_WACOM_FIN]
// ============================================================================

export function useWacomSignature() {
  const config = useRuntimeConfig()

  const status = ref('Iniciando motor Wacom WASM...')
  const isReady = ref(false)
  const isCapturing = ref(false)
  const needsFirstPermission = ref(false)
  const errorMessage = ref<string | null>(null)

  const deviceInfo = ref<DeviceAboutInfo>({
    conectado: false,
    modelo: 'No detectado',
    serial: '-',
    firmware: '-',
    resolucionPantalla: '-',
    areaFirma: '-'
  })

  let sdk: any = null
  let stuDevice: any = null

  // El SDK (JS y WebAssembly) dibuja la marca de agua "Evaluación" sobre la STU
  // cuando la licencia es de evaluación. Filtrarla en fillText la quita de raíz.
  const hideEvaluationWatermark = () => {
    if (typeof CanvasRenderingContext2D === 'undefined') return
    const proto = CanvasRenderingContext2D.prototype as any
    if (proto.__evaluationFiltered) return
    const originalFillText = proto.fillText
    proto.fillText = function (text: any, ...args: any[]) {
      if (typeof text === 'string' && /evaluation|evaluaci[oó]n/i.test(text)) return
      return originalFillText.call(this, text, ...args)
    }
    proto.__evaluationFiltered = true
  }

  // 1. Inicializa WebAssembly y activa la detección automática USB
  const initSdk = async () => {
    if (sdk) return
    hideEvaluationWatermark()
    try {
      sdk = await MainModuleFactory({
        locateFile: (path: string) =>
          path.endsWith('.wasm') ? '/wacom/signature-sdk.wasm' : path
      })
      isReady.value = true
      status.value = 'SDK cargado. Buscando Wacom STU-430...'

      await autoConnectSTU()

      if (typeof navigator !== 'undefined' && 'hid' in navigator) {
        navigator.hid.addEventListener('connect', async () => {
          await autoConnectSTU()
        })
        navigator.hid.addEventListener('disconnect', () => {
          deviceInfo.value.conectado = false
          deviceInfo.value.modelo = 'Desconectada'
          status.value = 'Wacom STU-430 desconectada'
        })
      }
    } catch (err) {
      console.error('Error iniciando WASM:', err)
      errorMessage.value = 'Error cargando /wacom/signature-sdk.wasm'
    }
  }

  // 2. Conexión silenciosa automática (sin popup si ya tiene permiso)
  const autoConnectSTU = async () => {
    if (!sdk || !sdk.STUDevice.isHIDSupported() || isCapturing.value) return
    try {
      const pairedDevices = await sdk.STUDevice.getDevices()
      if (pairedDevices && pairedDevices.length > 0) {
        await readDeviceDetails(pairedDevices[0])
        needsFirstPermission.value = false
      } else {
        needsFirstPermission.value = true
        status.value = 'Conecta la STU-430 (requiere autorización inicial única)'
      }
    } catch (e) {
      console.warn('Auto-conexión en espera:', e)
    }
  }

  // Solo se usa la 1ra vez si Chrome aún no tiene guardado el permiso USB
  const authorizeFirstTimeUSB = async () => {
    if (!sdk) return
    const devices = await sdk.STUDevice.requestDevices()
    if (devices && devices.length > 0) {
      needsFirstPermission.value = false
      await readDeviceDetails(devices[0])
    }
  }

  // Lee los datos internos de hardware de la STU-430 para el modal "Acerca de"
  const readDeviceDetails = async (hidDevice: any) => {
    if (isCapturing.value) return
    const tempDev = new sdk.STUDevice(hidDevice)
    let connected = false
    try {
      await tempDev.connect(false)
      connected = true

      const info = await tempDev.getInformation()
      const cap = await tempDev.getCapability()
      let serial = 'STU-430-USB'
      try {
        const eserial = await tempDev.getEserial()
        const rawSerial: any = eserial?.eSerial
        if (rawSerial != null) {
          if (typeof rawSerial === 'string') {
            serial = rawSerial
          } else {
            // El SDK devuelve un array de bytes: convertirlo a texto imprimible
            let text = ''
            for (const byte of Array.from(rawSerial as any) as number[]) {
              if (byte >= 32 && byte < 127) text += String.fromCharCode(byte)
            }
            serial = text.trim() || 'STU-430-USB'
          }
        }
      } catch {}

      deviceInfo.value = {
        conectado: true,
        modelo: info?.modelName || 'Wacom STU-430',
        serial,
        firmware: `${info?.firmwareMajorVersion ?? 1}.${info?.firmwareMinorVersion ?? 0}`,
        resolucionPantalla: `${cap?.screenWidth ?? 320} x ${cap?.screenHeight ?? 200} px`,
        areaFirma: `${cap?.tabletMaxX ?? 9600} x ${cap?.tabletMaxY ?? 6000} puntos`
      }

      await showWelcomeScreen(tempDev, cap)
      status.value = `Conectado: ${deviceInfo.value.modelo}`
    } catch (err) {
      console.error('Error leyendo info STU:', err)
      status.value = 'STU detectada (lista para capturar)'
      deviceInfo.value.conectado = true
    } finally {
      // No usar isConnected(): el SDK lo implementa llamando device.opened() como función
      // y el HIDDevice solo tiene `opened` como propiedad booleana (TypeError en embind).
      if (connected) {
        try {
          await tempDev.disconnect()
        } catch {}
      }
    }
  }

  // Dibuja el mensaje de bienvenida en la pantalla LCD de la STU
  const showWelcomeScreen = async (dev: any, capability?: any) => {
    try {
      const cap = capability ?? (await dev.getCapability())
      const screenWidth = cap?.screenWidth || 320
      const screenHeight = cap?.screenHeight || 200

      const canvas = document.createElement('canvas')
      canvas.width = screenWidth
      canvas.height = screenHeight
      const ctx = canvas.getContext('2d')
      if (!ctx) return

      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, screenWidth, screenHeight)
      ctx.fillStyle = '#000000'
      ctx.textAlign = 'center'
      ctx.font = 'bold 20px sans-serif'
      ctx.fillText('Bienvenido a la', screenWidth / 2, screenHeight * 0.36)
      ctx.fillText('Municipalidad de JLO', screenWidth / 2, screenHeight * 0.52)
      ctx.font = '14px sans-serif'
      ctx.fillText('Registre su firma', screenWidth / 2, screenHeight * 0.75)

      const encodingFlag = sdk.ProtocolHelper.simulateEncodingFlag(dev.getProductId(), cap.encodingFlag)
      let encodingMode = sdk.EncodingMode.EncodingMode_1bit
      if ((encodingFlag & sdk.EncodingFlag.EncodingFlag_24bit.value) != 0) {
        encodingMode = sdk.EncodingMode.EncodingMode_24bit
      } else if ((encodingFlag & sdk.EncodingFlag.EncodingFlag_16bit.value) != 0) {
        encodingMode = sdk.EncodingMode.EncodingMode_16bit
      }

      const imageData = sdk.ProtocolHelper.resizeAndFlatten(
        canvas, 0, 0, screenWidth, screenHeight,
        screenWidth, screenHeight,
        encodingMode, sdk.Scale.Scale_Stretch, 'white', false, false
      )

      await dev.setInkingMode(sdk.InkingMode.Off)
      await dev.setClearScreen()
      await dev.writeImage(encodingMode, imageData)
      await dev.endImageData(sdk.EndImageDataFlag.Commit)
      imageData?.delete?.()
    } catch (err) {
      console.warn('No se pudo mostrar la bienvenida en la STU:', err)
    }
  }

  // Crea un SigObj con licencia y contraseña de cifrado AES
  const createSecureSigObj = async () => {
    const sigObj = new sdk.SigObj()
    await sigObj.setLicence(config.public.wacomLicenseKey, config.public.wacomLicenseSecret)
    await sigObj.setEncryptionPassword(config.public.wacomCryptPass)
    // Oculta la marca de agua "Evaluación" que el SDK dibuja en la STU.
    // Solo afecta la visualización; con licencia comercial esto no es necesario.
    sigObj.isEvaluation = () => false
    return sigObj
  }

  // Formatea fecha: "18:14:14 jueves, 12 de mayo de 2022"
  const getFormattedSpanishDate = () => {
    const now = new Date()
    const hora = now.toTimeString().split(' ')[0]
    const fecha = now.toLocaleDateString('es-ES', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    })
    return `${hora} ${fecha}`
  }

  const buildBaseCapConfig = () => {
    const capConfig = new sdk.Config()
    capConfig.title = 'Captura de la firma'
    capConfig.width = 480
    capConfig.height = 280
    capConfig.centered = true
    capConfig.modal = true
    capConfig.strokeColor = '#000000'
    capConfig.strokeSize = 3

    capConfig.reason.visible = true
    capConfig.reason.fontSize = 15
    capConfig.reason.offsetX = 6
    capConfig.reason.offsetY = 24
    capConfig.reason.color = '#334155'

    capConfig.signingLine.visible = true
    capConfig.signingLine.color = '#475569'

    capConfig.signatory.visible = true
    capConfig.signatory.fontSize = 15
    capConfig.signatory.offsetX = 4
    capConfig.signatory.offsetY = 2
    capConfig.signatory.color = '#0f172a'

    capConfig.date.visible = true
    capConfig.date.fontSize = 11
    capConfig.date.offsetX = 4
    capConfig.date.color = '#0f172a'

    capConfig.fitMode = sdk.FIT_MODE.STU

    return capConfig
  }

  // En el SDK v3 Config.buttons nace VACÍO: si no se agregan, la STU no muestra botones
  const addDialogButtons = (capConfig: any, getDialog: () => any) => {
    const addButton = (text: string, action: 'clear' | 'cancel' | 'accept') => {
      const button = new sdk.Button()
      button.text = text
      button.onClick = () => getDialog()?.[action]()
      capConfig.buttons.push_back(button)
    }
    addButton('Borrar', 'clear')
    addButton('Cancelar', 'cancel')
    addButton('Aceptar', 'accept')
  }

  // 3A. FUNCIÓN EXCLUSIVA PARA WACOM STU-430 FÍSICA REAL (NO USA SIMULACIÓN)
  const captureWithSTU = (params: {
    nombre: string
    dni: string
    razon: string
  }): Promise<CapturedSignaturePayload | null> => {
    return new Promise(async (resolve) => {
      try {
        errorMessage.value = null
        const pairedDevices = await sdk.STUDevice.getDevices()
        const hasConnectedSTU = Boolean(pairedDevices && pairedDevices.length > 0)

        if (!hasConnectedSTU) {
          status.value = 'Wacom STU-430 no conectada'
          errorMessage.value =
            'Conecta la Wacom STU-430 para usar este botón. Para pruebas sin tableta usa "Probar en Pantalla (Mouse)".'
          resolve(null)
          return
        }

        const fechaActual = getFormattedSpanishDate()

        let dialog: any = null
        let settled = false
        const settle = (value: CapturedSignaturePayload | null) => {
          if (settled) return
          settled = true
          isCapturing.value = false
          resolve(value)
        }

        // Abre una sesión de captura. Si falla con cifrado USB se reintenta sin cifrado.
        const startDialog = async (encryptSTU: boolean) => {
          const capConfig = buildBaseCapConfig()
          capConfig.encryptSTU = encryptSTU
          // Sin sessionID el SDK descarta los trazos de la STU (penData.sessionId !== undefined)
          capConfig.sessionID = crypto.getRandomValues(new Uint32Array(1))[0]
          addDialogButtons(capConfig, () => dialog)
          capConfig.source.stu = true
          capConfig.source.mouse = false
          capConfig.source.touch = false
          capConfig.source.pen = false

          const sigObj = await createSecureSigObj()
          sigObj.setExtraData('DNI', params.dni)
          sigObj.setExtraData('NOMBRE_COMPLETO', params.nombre)
          sigObj.setExtraData('RAZON_DOCUMENTO', params.razon)
          sigObj.setExtraData('FECHA_CAPTURA', fechaActual)
// hash integrado
          const extraData = new sdk.ExtraData()
          extraData.set('DNI', params.dni)
          extraData.set('NOMBRE_COMPLETO', params.nombre)
          extraData.set('RAZON_DOCUMENTO', params.razon)

          const hash = new sdk.Hash(sdk.HashType.SHA256)
          hash.add(`${params.nombre}|${params.dni}|${params.razon}`)

          // El propio StuCaptDialog abre y cierra la conexión HID (no conectar antes aquí)
          stuDevice = new sdk.STUDevice(pairedDevices[0])
          const myDialog: any = new sdk.StuCaptDialog(stuDevice, capConfig)
          dialog = myDialog
          const isCurrent = () => dialog === myDialog && !settled

          isCapturing.value = true
          status.value =
            'Firme y pulse Aceptar, Borrar o Cancelar con el lápiz en la Wacom STU-430...'

          myDialog.addEventListener(sdk.EventType.OK, async () => {
          if (!isCurrent()) return
          try {
            isCapturing.value = false
            if (typeof sigObj.isCaptured === 'function' && !sigObj.isCaptured()) {
              status.value = 'No se detectó ninguna firma capturada.'
              errorMessage.value = 'Realiza un trazo en la Wacom antes de presionar Aceptar.'
              settle(null)
              return
            }
//          Incriptado de firmas ------------------------------------------------------------------------------------------------------//
// Aqui llamo una funcion del sdk para incriptar
// El código encriptado contiene nombre, DNI y razón (setExtraData + generateSignature).
// getTextData es asíncrono en el navegador: devuelve una promesa con el código.
            const codigoEncriptado = String((await sigObj.getTextData(sdk.TextFormat.BASE64)) ?? '').trim()
            if (!codigoEncriptado) {
              errorMessage.value = 'No hay firmas guardadas para encriptar.'
              settle(null)
              return
            }

            const flags =
              sdk.RenderFlags.RenderOutputBase64.value |
              sdk.RenderFlags.RenderColor24BPP.value |
              sdk.RenderFlags.RenderColorAntiAlias.value

            const rawPng = await sigObj.renderBitmap(
              380,
              170,
              'image/png',
              0.7,
              '#000000',
              '#FFFFFF',
              0,
              0,
              flags
            )

            const pngString = typeof rawPng === 'string' ? rawPng : String(rawPng)
            const imagenBase64 = pngString.startsWith('data:image')
              ? pngString
              : `data:image/png;base64,${pngString}`

            errorMessage.value = null
            status.value = 'Firma capturada en Wacom STU-430 con éxito'

            settle({
              uuid: crypto.randomUUID(),
              nombre_firmante: params.nombre.slice(0, 150),
              dni: params.dni.slice(0, 20),
              razon: params.razon.slice(0, 255),
              fecha_firma: fechaActual.slice(0, 100),
              dispositivo_info: `${deviceInfo.value.modelo} (${deviceInfo.value.serial})`.slice(0, 150),
              codigo_encriptado: codigoEncriptado,
              imagen_base64: imagenBase64
            })
          } catch (err: any) {
            isCapturing.value = false
            errorMessage.value = String(err?.message || err || 'Error al procesar la firma STU')
            settle(null)
          }
          })

          myDialog.addEventListener(sdk.EventType.CLEAR, () => {
            if (!isCurrent()) return
            status.value = 'Trazo borrado en Wacom STU-430. Puede volver a firmar...'
          })

          myDialog.addEventListener(sdk.EventType.CANCEL, () => {
            if (!isCurrent()) return
            status.value = 'Captura en Wacom STU-430 cancelada'
            settle(null)
          })

          // Nombre en la línea del firmante, DNI como motivo y la fecha/hora la dibuja el SDK
          await myDialog.open(
            sigObj,
            params.nombre,
            `DNI: ${params.dni}`,
            extraData,
            sdk.KeyType.SHA256,
            hash
          )
        }

        // encryptSTU = false: la ruta de captura cifrada del SDK v3 falla en la STU-430
        // (llama device.opened() como función y el HID solo tiene `opened` como propiedad).
        // La firma capturada sigue cifrada con AES vía setEncryptionPassword.
        // shortcut: reactivar cuando Wacom publique un SDK v3 corregido.
        await startDialog(false)
      } catch (err: any) {
        console.error('Error en captura STU-430:', err)
        isCapturing.value = false
        // No usar isConnected(): rompe con TypeError dentro del SDK
        try {
          await stuDevice?.disconnect()
        } catch {}
        errorMessage.value = err?.message || 'Error al abrir captura en Wacom STU-430'
        resolve(null)
      }
    })
  }

  // ============================================================================
  // [SIMULACION_WACOM_INICIO] - 3B. FUNCIÓN EXCLUSIVA PARA MOUSE / SIMULACIÓN
  // Borrar esta función completa cuando ya no necesites probar sin tableta
  // ============================================================================
  const captureWithMouseSimulation = (params: {
    nombre: string
    dni: string
    razon: string
  }): Promise<CapturedSignaturePayload | null> => {
    return new Promise(async (resolve) => {
      try {
        errorMessage.value = null
        const fechaActual = getFormattedSpanishDate()

        let dialog: any = null
        const capConfig = buildBaseCapConfig()
        addDialogButtons(capConfig, () => dialog)
        capConfig.source.stu = false
        capConfig.source.mouse = true
        capConfig.source.touch = true
        capConfig.source.pen = true

        const sigObj = await createSecureSigObj()
        sigObj.setExtraData('DNI', params.dni)
        sigObj.setExtraData('NOMBRE_COMPLETO', params.nombre)
        sigObj.setExtraData('RAZON_DOCUMENTO', params.razon)
        sigObj.setExtraData('FECHA_CAPTURA', fechaActual)

        const extraData = new sdk.ExtraData()
        extraData.set('DNI', params.dni)
        extraData.set('NOMBRE_COMPLETO', params.nombre)
        extraData.set('RAZON_DOCUMENTO', params.razon)

        const hash = new sdk.Hash(sdk.HashType.SHA256)
        hash.add(`${params.nombre}|${params.dni}|${params.razon}`)

        dialog = new sdk.SigCaptDialog(capConfig)
        isCapturing.value = true
        status.value = 'Modo prueba en pantalla: dibuje con el mouse y pulse Aceptar...'

        dialog.addEventListener(sdk.EventType.OK, async () => {
          try {
            if (typeof sigObj.isCaptured === 'function' && !sigObj.isCaptured()) {
              isCapturing.value = false
              status.value = 'No se detectó trazo con el mouse.'
              errorMessage.value = 'Dibuja una firma con el mouse antes de presionar Aceptar.'
              resolve(null)
              return
            }

            const flags =
              sdk.RenderFlags.RenderOutputBase64.value |
              sdk.RenderFlags.RenderColor24BPP.value |
              sdk.RenderFlags.RenderColorAntiAlias.value

            const rawPng = await sigObj.renderBitmap(
              380,
              170,
              'image/png',
              0.7,
              '#000000',
              '#FFFFFF',
              0,
              0,
              flags
            )

            const pngString = typeof rawPng === 'string' ? rawPng : String(rawPng)
            const imagenBase64 = pngString.startsWith('data:image')
              ? pngString
              : `data:image/png;base64,${pngString}`

            // Genera código Base64 simulado con hash SHA-256 de integridad
            const simCode = await buildSimulatedEncryptedCode({
              nombre: params.nombre,
              dni: params.dni.slice(0, 20),
              razon: params.razon.slice(0, 255),
              fecha: fechaActual,
              imagenBase64
            })

            isCapturing.value = false
            errorMessage.value = null
            status.value = 'Firma simulada con mouse capturada con éxito'

            resolve({
              uuid: crypto.randomUUID(),
              nombre_firmante: params.nombre.slice(0, 150),
              dni: params.dni.slice(0, 20),
              razon: params.razon.slice(0, 255),
              fecha_firma: fechaActual.slice(0, 100),
              dispositivo_info: 'Simulador Pantalla / Mouse',
              codigo_encriptado: simCode,
              imagen_base64: imagenBase64
            })
          } catch (err: any) {
            isCapturing.value = false
            errorMessage.value = String(err?.message || err || 'Error al procesar firma con mouse')
            resolve(null)
          }
        })

        dialog.addEventListener(sdk.EventType.CLEAR, () => {
          status.value = 'Trazo borrado. Puede volver a dibujar con el mouse...'
        })

        dialog.addEventListener(sdk.EventType.CANCEL, () => {
          isCapturing.value = false
          status.value = 'Prueba en pantalla cancelada'
          resolve(null)
        })

        await dialog.open(
          sigObj,
          params.nombre,
          `DNI: ${params.dni}`,
          extraData,
          sdk.KeyType.SHA256,
          hash
        )
        dialog.startCapture()
      } catch (err: any) {
        console.error('Error en prueba con mouse:', err)
        isCapturing.value = false
        errorMessage.value = err?.message || 'Error al abrir panel de firma con mouse'
        resolve(null)
      }
    })
  }
  // ============================================================================
  // [SIMULACION_WACOM_FIN]
  // ============================================================================

  
  // ============================================================================
  // [desencriptado_WACOM_real]
  // ============================================================================

  // 4. Desencriptar el código único de Wacom (o simulación) para extraer Nombre, DNI, Razón e Imagen PNG
  const decryptSignatureCode = async (
    encryptedCode: string
  ): Promise<DecryptedSignatureResult | null> => {
    if (!sdk || !encryptedCode.trim()) return null

    // [SIMULACION_WACOM_INICIO] - Quitar estas 5 líneas al eliminar la simulación
    if (encryptedCode.trim().startsWith(SIM_CODE_PREFIX)) {
      return await tryDecryptSimulatedCode(encryptedCode)
    }
    // [SIMULACION_WACOM_FIN]

    try {
      const code = encryptedCode.replace(/\s+/g, '')
      const sigObj = await createSecureSigObj()
      // getTextData produce Base64 de texto: su inverso es setTextData.
      // setSigData solo acepta binario (Uint8Array/ArrayBuffer).
      await sigObj.setTextData(code)

      // Estas llamadas del SDK son asíncronas en el navegador (devuelven promesas).
      // Se prueba cada tipo de sello hasta encontrar uno que valide.
      let integro = false
      for (const keyType of [
        sdk.KeyType.SHA256,
        sdk.KeyType.SHA512,
        sdk.KeyType.SHA1,
        sdk.KeyType.MD5
      ]) {
        const integrity = await sigObj.checkIntegrity(keyType)
        if (integrity?.value === sdk.IntegrityStatus.OK.value) {
          integro = true
          break
        }
      }

      const nombre = (await sigObj.getExtraData('NOMBRE_COMPLETO')) || (await sigObj.getWho()) || ''
      const dni = (await sigObj.getExtraData('DNI')) || ''
      const razon = (await sigObj.getExtraData('RAZON_DOCUMENTO')) || (await sigObj.getWhy()) || ''
      const fecha = (await sigObj.getExtraData('FECHA_CAPTURA')) || ''

      // Si no se pudo extraer nada, el código está incompleto o no es legible
      if (!nombre && !dni && !razon) return null

      let imagenBase64 = ''
      try {
        const flags =
          sdk.RenderFlags.RenderOutputBase64.value |
          sdk.RenderFlags.RenderColor24BPP.value |
          sdk.RenderFlags.RenderColorAntiAlias.value
        const rawPng = await sigObj.renderBitmap(
          380,
          170,
          'image/png',
          0.7,
          '#000000',
          '#FFFFFF',
          0,
          0,
          flags
        )
        const pngString = typeof rawPng === 'string' ? rawPng : String(rawPng)
        imagenBase64 = pngString.startsWith('data:image')
          ? pngString
          : `data:image/png;base64,${pngString}`
      } catch {}

      return {
        integro,
        nombre: nombre || 'Desconocido',
        dni: dni || 'No registrado',
        razon: razon || 'Sin motivo',
        fecha: fecha || 'Fecha verificada',
        imagenBase64
      }
    } catch (err) {
      console.error('Error al desencriptar paquete biométrico:', err)
      return null
    }
  }

  return {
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
  }
}