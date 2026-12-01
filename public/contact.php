<?php
/**
 * Formulaire de contact de l'accueil (phrase à trous).
 * Reçoit nom, société, téléphone et e-mail en POST, vérifie, et envoie la phrase complétée
 * par e-mail. Répond en JSON quand la page l'appelle en arrière-plan (fetch), ou redirige
 * vers l'accueil si le formulaire est envoyé sans JavaScript.
 *
 * Ne fonctionne pas en local (Astro ne lance pas PHP) : à tester sur Infomaniak.
 */
declare(strict_types=1);

// --- Réglages ---------------------------------------------------------------
// Adresse qui reçoit les messages
const CONTACT_TO = 'hey@cedricstoecklin.com';
// Expéditeur : une adresse existante de ton domaine (Infomaniak refuse un expéditeur extérieur)
const CONTACT_FROM = 'hey@cedricstoecklin.com';
// Délai minimum entre l'affichage de la page et l'envoi (en secondes) : un robot va plus vite
const MIN_SECONDS = 3;
// ----------------------------------------------------------------------------

$wantsJson = str_contains($_SERVER['HTTP_ACCEPT'] ?? '', 'application/json');

function reply(bool $ok, string $error = '', int $status = 200): void
{
    global $wantsJson;
    if ($wantsJson) {
        http_response_code($status);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(['ok' => $ok, 'error' => $error], JSON_UNESCAPED_UNICODE);
    } else {
        header('Location: /' . ($ok ? '?contact=ok' : '?contact=erreur') . '#contact', true, 303);
    }
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    reply(false, 'method', 405);
}

// Champ piège invisible : un humain le laisse vide
if (trim((string) ($_POST['site'] ?? '')) !== '') {
    reply(true); // on fait comme si tout allait bien, sans rien envoyer
}

// Temps de remplissage : trop rapide = robot
$started = (int) ($_POST['t'] ?? 0);
if ($started > 0 && (time() - intdiv($started, 1000)) < MIN_SECONDS) {
    reply(true);
}

// Nettoyage : une ligne, longueur bornée (et pas de retour à la ligne : pas d'injection d'en-têtes)
function field(string $name, int $max): string
{
    $value = (string) ($_POST[$name] ?? '');
    $value = preg_replace('/[\r\n\t]+/', ' ', $value) ?? '';
    return mb_substr(trim($value), 0, $max);
}

$nom = field('nom', 120);
$societe = field('societe', 160);
$tel = field('tel', 40);
$email = field('email', 200);

if ($nom === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    reply(false, 'champs', 422);
}

$phrase = "Salut Cédric, je m'appelle {$nom}"
    . ($societe !== '' ? ", de la société {$societe}" : '')
    . '. Pourriez-vous revenir vers moi'
    . ($tel !== '' ? " au {$tel}" : '')
    . " ou par mail à l'adresse {$email} ?";

$body = $phrase . "\n\n"
    . "—\n"
    . "Nom : {$nom}\n"
    . 'Société : ' . ($societe !== '' ? $societe : '—') . "\n"
    . 'Téléphone : ' . ($tel !== '' ? $tel : '—') . "\n"
    . "E-mail : {$email}\n"
    . 'Envoyé le ' . date('d/m/Y à H:i') . ' depuis web.cedricstoecklin.com';

$subject = mb_encode_mimeheader('Projet — ' . $nom . ($societe !== '' ? " ({$societe})" : ''), 'UTF-8');

$headers = [
    'From: ' . mb_encode_mimeheader('CSS — site web', 'UTF-8') . ' <' . CONTACT_FROM . '>',
    'Reply-To: ' . $email, // « Répondre » écrit directement au visiteur
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: 8bit',
];

$sent = mail(CONTACT_TO, $subject, $body, implode("\r\n", $headers), '-f' . CONTACT_FROM);

reply($sent, $sent ? '' : 'envoi', $sent ? 200 : 500);
