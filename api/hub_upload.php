<?php
// Admin only. Big photo/video upload in small pieces (so PHP's upload size limits do not matter, up to 100 GB per file).
//   ?action=start     JSON {name,size,mime}                 -> {id, chunk}
//   ?action=chunk&id=&offset=   raw bytes in the body        -> {have}
//   ?action=complete  JSON {id, meta:{title,caption,pinned,ratio,fit,w,h}} -> {post}
//   ?action=abort     JSON {id}
require __DIR__ . '/hub_lib.php';
@set_time_limit(0);
$pdo = db();
require_admin();
[$media, $tmp] = hub_dirs();
const CHUNK = 4 * 1024 * 1024;
$action = $_GET['action'] ?? '';
$okId = fn($id) => is_string($id) && preg_match('/^[a-f0-9]{24}$/', $id);

if ($action === 'chunk') {
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST' || ($_SERVER['HTTP_X_PS_CLIENT'] ?? '') !== '1') fail(403, 'Bad request.');
    $id = $_GET['id'] ?? ''; $offset = (int)($_GET['offset'] ?? -1);
    if (!$okId($id) || !is_file("$tmp/$id.json")) fail(404, 'Upload not found. Please start again.');
    $meta = json_decode(file_get_contents("$tmp/$id.json"), true); $part = "$tmp/$id.part";
    clearstatcache(true, $part); $have = is_file($part) ? filesize($part) : 0;
    if ($offset !== $have) json_out(['ok' => false, 'error' => 'Out of order chunk.', 'have' => $have], 409);
    $in = fopen('php://input', 'rb'); $out = fopen($part, 'ab');
    if (!$in || !$out) fail(500, 'Cannot write to the uploads folder.');
    $n = stream_copy_to_stream($in, $out, CHUNK + 1024); fclose($in); fclose($out);
    clearstatcache(true, $part); $have = filesize($part);
    if ($have > (int)$meta['size']) { @unlink($part); fail(400, 'File is larger than announced.'); }
    json_out(['ok' => true, 'have' => $have]);
}

$b = require_post();
// Remove abandoned uploads older than a day.
foreach (glob("$tmp/*.{part,json}", GLOB_BRACE) ?: [] as $f) if (filemtime($f) < time() - 86400) @unlink($f);

if ($action === 'start') {
    $size = (int)($b['size'] ?? 0); $mime = strtolower((string)($b['mime'] ?? ''));
    if ($size <= 0) fail(400, 'Empty file.');
    if ($size > HUB_MAX_BYTES) fail(400, 'File is larger than 100 GB.');
    if (!isset(HUB_TYPES[$mime])) fail(400, 'This file type is not supported. Use JPG, PNG, WebP, GIF, MP4, WebM or MOV.');
    hub_require_room($pdo, $size);
    $free = @disk_free_space($media);
    if ($free !== false && $size + 100 * 1048576 > $free) fail(507, 'Not enough free disk space on the server.');
    $id = bin2hex(random_bytes(12));
    file_put_contents("$tmp/$id.json", json_encode(['size' => $size, 'mime' => $mime]));
    file_put_contents("$tmp/$id.part", '');
    json_out(['ok' => true, 'id' => $id, 'chunk' => CHUNK]);
}
if ($action === 'abort') {
    $id = $b['id'] ?? ''; if ($okId($id)) { @unlink("$tmp/$id.part"); @unlink("$tmp/$id.json"); }
    json_out(['ok' => true]);
}
if ($action === 'complete') {
    $id = $b['id'] ?? ''; if (!$okId($id) || !is_file("$tmp/$id.json")) fail(404, 'Upload not found. Please start again.');
    $meta = json_decode(file_get_contents("$tmp/$id.json"), true); $part = "$tmp/$id.part";
    clearstatcache(true, $part);
    if (filesize($part) !== (int)$meta['size']) fail(400, 'Upload is incomplete (' . filesize($part) . ' of ' . $meta['size'] . ' bytes).');
    hub_require_room($pdo, (int)$meta['size']);        // re-check: another upload may have used the space meanwhile
    $mime = $meta['mime'];
    if (function_exists('finfo_open') && ($fi = finfo_open(FILEINFO_MIME_TYPE))) {      // trust the file contents, not the browser
        $real = finfo_file($fi, $part); finfo_close($fi);
        if ($real === 'video/x-m4v') $real = 'video/mp4';
        if (!isset(HUB_TYPES[$real]) || (strtok($real, '/') !== strtok($mime, '/'))) { @unlink($part); @unlink("$tmp/$id.json"); fail(400, 'The file content is not a supported photo or video.'); }
        $mime = $real;
    }
    $m = is_array($b['meta'] ?? null) ? $b['meta'] : [];
    $pid = 'H' . bin2hex(random_bytes(8)); $file = $pid . '.' . HUB_TYPES[$mime];
    if (!@rename($part, "$media/$file")) {
        if (!@copy($part, "$media/$file")) fail(500, 'Could not save the file into the uploads folder.');
        @unlink($part);
    }
    @unlink("$tmp/$id.json");
    $ratio = in_array($m['ratio'] ?? '', ['auto', '4/5', '9/16', '1/1', '4/3', '16/9'], true) ? $m['ratio'] : 'auto';
    $fit = in_array($m['fit'] ?? '', ['contain', 'cover'], true) ? $m['fit'] : 'contain';
    $row = ['id' => $pid, 'type' => strtok($mime, '/'), 'mime' => $mime, 'title' => hub_clean_text((string)($m['title'] ?? ''), 200),
        'caption' => hub_clean_text((string)($m['caption'] ?? ''), 2000), 'created_at' => date('Y-m-d H:i:s'), 'pinned' => !empty($m['pinned']) ? 1 : 0,
        'ratio' => $ratio, 'fit' => $fit, 'w' => max(0, min(100000, (int)($m['w'] ?? 0))), 'h' => max(0, min(100000, (int)($m['h'] ?? 0))),
        'size' => (int)$meta['size'], 'file' => $file, 'shares' => 0];
    $pdo->prepare('INSERT INTO hub_posts (' . implode(',', array_keys($row)) . ') VALUES (' . implode(',', array_fill(0, count($row), '?')) . ')')->execute(array_values($row));
    hub_bump($pdo);
    json_out(['ok' => true, 'post' => hub_post_json($row)]);
}
fail(400, 'Unknown action.');
