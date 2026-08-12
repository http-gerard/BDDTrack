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

$email = $input['email'] ?? '';
$name = $input['name'] ?? '';
$company = $input['company'] ?? '';
$phone = $input['phone'] ?? '';
$totalScore = $input['totalScore'] ?? 0;

$acUrl = rtrim($config['activecampaign']['url'], '/');
$acKey = $config['activecampaign']['key'];
$acListId = $config['activecampaign']['list_id'];
$tagName = $config['activecampaign']['tag_name'];

function ac_request($method, $endpoint, $data = null) {
    global $acUrl, $acKey;
    $ch = curl_init("$acUrl$endpoint");
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_CUSTOMREQUEST, $method);
    if ($data) {
        curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($data));
    }
    curl_setopt($ch, CURLOPT_HTTPHEADER, [
        "Api-Token: $acKey",
        'Content-Type: application/json'
    ]);
    $response = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    return ['status' => $httpCode, 'data' => json_decode($response, true)];
}

// 1. Sync Contact
$names = explode(' ', $name);
$firstName = $names[0];
$lastName = count($names) > 1 ? implode(' ', array_slice($names, 1)) : '';

$res = ac_request('POST', '/api/3/contact/sync', [
    'contact' => [
        'email' => $email,
        'firstName' => $firstName,
        'lastName' => $lastName,
        'phone' => $phone
    ]
]);

if ($res['status'] >= 400) {
    http_response_code(500);
    echo json_encode(['error' => 'Sync failed', 'details' => $res['data']]);
    exit;
}

$contactId = $res['data']['contact']['id'];

// 2. Get or Create Tag
$tagId = null;
$res = ac_request('GET', '/api/3/tags?search=' . urlencode($tagName));
if ($res['status'] < 400 && !empty($res['data']['tags'])) {
    foreach ($res['data']['tags'] as $tag) {
        if ($tag['tag'] === $tagName) {
            $tagId = $tag['id'];
            break;
        }
    }
}

if (!$tagId) {
    $res = ac_request('POST', '/api/3/tags', [
        'tag' => ['tag' => $tagName, 'tagType' => 'contact', 'description' => 'Sales Scan Lead']
    ]);
    if ($res['status'] < 400) {
        $tagId = $res['data']['tag']['id'];
    }
}

// 3. Add Tag to Contact
if ($tagId) {
    ac_request('POST', '/api/3/contactTags', [
        'contactTag' => ['contact' => $contactId, 'tag' => $tagId]
    ]);
}

// 4. Add to List
if ($acListId) {
    ac_request('POST', '/api/3/contactLists', [
        'contactList' => [
            'list' => $acListId,
            'contact' => $contactId,
            'status' => 1
        ]
    ]);
}

// 5. Add Note
ac_request('POST', '/api/3/notes', [
    'note' => [
        'note' => "Sales Check Score: $totalScore%. Bedrijf: $company. Status: Lead.",
        'relid' => $contactId,
        'reltype' => 'Subscriber'
    ]
]);

echo json_encode(['success' => true, 'contactId' => $contactId]);
