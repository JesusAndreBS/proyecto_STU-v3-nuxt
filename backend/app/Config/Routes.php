<?php

use CodeIgniter\Router\RouteCollection;

/** @var RouteCollection $routes */
$routes->get('/', 'Home::index');

$routes->group('api', ['namespace' => 'App\Controllers\Api'], function ($routes) {
    $routes->options('firmas', 'FirmasController::options');
    $routes->options('firmas/verificar', 'FirmasController::options');
    $routes->get('firmas', 'FirmasController::index');
    $routes->post('firmas', 'FirmasController::create');
    $routes->post('firmas/verificar', 'FirmasController::verificar');
});