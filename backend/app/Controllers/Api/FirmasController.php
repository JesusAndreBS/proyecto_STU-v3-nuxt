<?php

namespace App\Controllers\Api;

use CodeIgniter\RESTful\ResourceController;
use App\Models\FirmaModel;

class FirmasController extends ResourceController
{
    protected $format = 'json';

    private function cors($response)
    {
        return $response->setHeader('Access-Control-Allow-Origin', 'http://localhost:3000')
            ->setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
            ->setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, Accept, Origin');
    }

    // Maneja el preflight OPTIONS para evitar errores de CORS
    public function options()
    {
        return $this->cors($this->response->setStatusCode(200))->setJSON([]);
    }

    // GET /api/firmas
    public function index()
    {
        $model = new FirmaModel();
        return $this->cors($this->respond($model->orderBy('id', 'DESC')->findAll()));
    }

    // POST /api/firmas
    public function create()
    {
        $data = $this->request->getJSON(true);

        if (
            !$data ||
            empty($data['codigo_encriptado']) ||
            empty($data['nombre_firmante']) ||
            empty($data['dni'])
        ) {
            return $this->cors($this->failValidationErrors(
                'Faltan campos obligatorios (nombre_firmante, dni o codigo_encriptado).'
            ));
        }

        $nombreFirmante = trim((string) $data['nombre_firmante']);
        $dni            = trim((string) $data['dni']);
        $razon          = trim((string) ($data['razon'] ?? 'Document approval'));
        $fechaFirma     = trim((string) ($data['fecha_firma'] ?? date('Y-m-d H:i:s')));
        $dispositivo    = trim((string) ($data['dispositivo_info'] ?? 'Wacom STU-430'));
        $codigoEncript  = (string) $data['codigo_encriptado'];
        $imagenBase64   = (string) ($data['imagen_base64'] ?? '');

        // Sello SHA-256 único para garantizar que nadie alteró la firma
        $hashIntegridad = hash(
            'sha256',
            $codigoEncript . '|' . $dni . '|' . $nombreFirmante
        );

        $model = new FirmaModel();
        $payload = [
            'uuid'              => $data['uuid'] ?? uniqid('sig_', true),
            'nombre_firmante'   => $nombreFirmante,
            'dni'               => $dni,
            'razon'             => $razon,
            'fecha_firma'       => $fechaFirma,
            'dispositivo_info'  => $dispositivo,
            'codigo_encriptado' => $codigoEncript,
            'imagen_base64'     => $imagenBase64,
            'hash_integridad'   => $hashIntegridad,
        ];

        try {
            $insertedId = $model->insert($payload, false);
        } catch (\Exception $e) {
            return $this->cors($this->failServerError(
                'Error de base de datos al guardar la firma: ' . $e->getMessage()
            ));
        }

        if ($insertedId === false) {
            return $this->cors($this->failServerError(
                'No se pudo insertar la firma en MySQL: ' . implode(', ', $model->errors())
            ));
        }

        return $this->cors($this->respondCreated([
            'status'  => 'ok',
            'message' => 'Firma digital encriptada almacenada en MySQL',
            'hash'    => $hashIntegridad,
            'id'      => (int) $insertedId,
        ]));
    }

    // POST /api/firmas/verificar (Busca por código encriptado y devuelve los datos originales)
    public function verificar()
    {
        $data   = $this->request->getJSON(true);
        $codigo = trim((string) ($data['codigo_encriptado'] ?? ''));

        if ($codigo === '') {
            return $this->cors($this->failValidationErrors('Debes enviar codigo_encriptado.'));
        }

        $model    = new FirmaModel();
        $registro = $model->where('codigo_encriptado', $codigo)->first();

        if (!$registro) {
            return $this->cors($this->failNotFound(
                'El código encriptado no coincide con ninguna firma auténtica en la base de datos (posible alteración).'
            ));
        }

        $hashRecalculado = hash(
            'sha256',
            $registro['codigo_encriptado'] . '|' . $registro['dni'] . '|' . $registro['nombre_firmante']
        );
        $esIntegro = hash_equals((string) $registro['hash_integridad'], $hashRecalculado);

        return $this->cors($this->respond([
            'integro' => $esIntegro,
            'firma'   => $registro,
        ]));
    }
}
