<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    exit(0);
}

$config = require 'config.php';
$input = json_decode(file_get_contents('php://input'), true);

if (!$input) {
    echo json_encode(['error' => 'No input provided']);
    exit(1);
}

$name = $input['name'] ?? '';
$email = $input['email'] ?? '';
$company = $input['company'] ?? '';
$phone = $input['phone'] ?? '';
$appointmentTime = $input['appointmentTime'] ?? '';

$apiKey = $config['resend']['api_key'];

$ch = curl_init('https://api.resend.com/emails');
$payload = json_encode([
    'from' => 'onboarding@resend.dev',
    'to' => 'pannenkoekenheld@outlook.com',
    'subject' => "Nieuwe Afspraak Aanvraag: $name",
    'html' => "
        <h1>Nieuwe Afspraak Aanvraag</h1>
        <p><strong>Naam:</strong> $name</p>
        <p><strong>E-mail:</strong> $email</p>
        <p><strong>Bedrijf:</strong> $company</p>
        <p><strong>Telefoon:</strong> $phone</p>
        <p><strong>Voorkeursmoment:</strong> $appointmentTime</p>
        <hr />
        <p>Deze aanvraag is verstuurd via de SalesWise SalesCheck.</p>
    "
]);

curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_POST, true);
curl_setopt($ch, CURLOPT_POSTFIELDS, $payload);
curl_setopt($ch, CURLOPT_HTTPHEADER, [
    "Authorization: Bearer $apiKey",
    'Content-Type: application/json'
]);

$response = curl_exec($ch);
$httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);

if ($httpCode >= 200 && $httpCode < 300) {
    echo json_encode(['success' => true, 'data' => json_decode($response)]);
} else {
    http_response_code(500);
    echo json_encode(['error' => 'Failed to send email', 'details' => json_decode($response)]);
}
