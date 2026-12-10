<?php

namespace App\Models;

use CodeIgniter\Model;

class FirmaModel extends Model
{
    protected $table            = 'firmas_digitales';
    protected $primaryKey       = 'id';
    protected $useAutoIncrement = true;
    protected $returnType       = 'array';
    protected $useSoftDeletes   = false;
    protected $protectFields    = true;
    protected $useTimestamps    = false;

    protected $allowedFields = [
        'uuid',
        'nombre_firmante',
        'dni',
        'razon',
        'fecha_firma',
        'dispositivo_info',
        'codigo_encriptado',
        'imagen_base64',
        'hash_integridad',
    ];
}