<?php
declare(strict_types=1);

namespace App\Services;

use App\Core\Config;
use App\Core\FileCache;

/**
 * Giai đoạn 19: bản ứng dụng Android mới nhất đã phát hành, để website hiện nút "Tải ứng dụng Android" và báo "Có bản mới".
 *
 * Nguồn: mục Releases của repo GitHub (do .github/workflows/android-release.yml đăng, tên thẻ "android-vX.Y.Z", tệp PHCarPlay.apk).
 * Hỏi GitHub tối đa mỗi 30 phút cho cả website (FileCache), lỗi thì 5 phút mới hỏi lại; GitHub không trả lời được thì trả null
 * và website chỉ ẩn phần "bản mới" - không có gì hỏng theo.
 * Link tải luôn là link cố định ".../releases/latest/download/PHCarPlay.apk": người dùng luôn nhận bản mới nhất, kể cả khi
 * thông tin trong bộ nhớ đệm đã cũ vài phút.
 *
 * $transport (dùng khi kiểm thử): function (string $url): array{0:int,1:string} (mã HTTP, nội dung).
 */
final class AppReleaseService
{
    public const CACHE_KEY = 'app_release_android';
    public const TTL_OK = 1800;
    public const TTL_FAIL = 300;
    public const TAG_PREFIX = 'android-v';

    private FileCache $cache;
    /** @var callable|null */
    private $transport;
    private ?array $cfg;

    public function __construct(FileCache $cache, ?array $cfg = null, ?callable $transport = null)
    {
        $this->cache = $cache;
        $this->cfg = $cfg;
        $this->transport = $transport;
    }

    /** Có bật nút tải không (đã cấu hình repo hợp lệ). */
    public function enabled(): bool
    {
        return $this->repo() !== '';
    }

    /** Link tải cố định của bản mới nhất, '' nếu tắt. */
    public function downloadUrl(): string
    {
        $repo = $this->repo();
        return $repo === '' ? '' : 'https://github.com/' . $repo . '/releases/latest/download/' . $this->asset();
    }

    /**
     * { enabled, url, version|null, size|null, published_at|null }.
     * version null = chưa phát hành bản nào hoặc tạm thời không hỏi được GitHub.
     */
    public function android(): array
    {
        if (!$this->enabled()) {
            return ['enabled' => false, 'url' => '', 'version' => null, 'size' => null, 'published_at' => null];
        }
        $info = $this->cache->get(self::CACHE_KEY);
        if (!is_array($info) || ($info['repo'] ?? '') !== $this->repo() . '@' . $this->apiBase()) {
            $info = $this->fetchLatest();
            $this->cache->set(self::CACHE_KEY, $info, $info['version'] === null ? self::TTL_FAIL : self::TTL_OK);
        }
        return [
            'enabled' => true,
            'url' => $this->downloadUrl(),
            'version' => $info['version'],
            'size' => $info['size'],
            'published_at' => $info['published_at'],
        ];
    }

    /** Đọc câu trả lời của GitHub "releases/latest". Hàm thuần, public để kiểm thử. */
    public static function parseRelease(string $json, string $asset): array
    {
        $none = ['version' => null, 'size' => null, 'published_at' => null];
        $data = json_decode($json, true);
        if (!is_array($data) || !empty($data['draft']) || !empty($data['prerelease'])) {
            return $none;
        }
        $tag = (string) ($data['tag_name'] ?? '');
        if (strpos($tag, self::TAG_PREFIX) !== 0) {
            return $none;
        }
        $version = substr($tag, strlen(self::TAG_PREFIX));
        if (preg_match('/^\d{1,4}(\.\d{1,4}){0,2}$/', $version) !== 1) {
            return $none;
        }
        $size = null;
        foreach ((array) ($data['assets'] ?? []) as $a) {
            if (is_array($a) && ($a['name'] ?? '') === $asset) {
                $size = isset($a['size']) ? (int) $a['size'] : null;
                break;
            }
        }
        if ($size === null) {
            return $none;   // Release chưa có tệp APK (đang tải lên dở) thì coi như chưa có
        }
        $published = (string) ($data['published_at'] ?? '');
        return [
            'version' => $version,
            'size' => $size,
            'published_at' => preg_match('/^\d{4}-\d{2}-\d{2}T/', $published) === 1 ? $published : null,
        ];
    }

    private function fetchLatest(): array
    {
        $url = $this->apiBase() . '/repos/' . $this->repo() . '/releases/latest';
        try {
            [$code, $body] = $this->transport !== null
                ? ($this->transport)($url)
                : UpstreamClient::fetch($url, 6, true);
        } catch (\Throwable $e) {
            $code = 0;
            $body = '';
        }
        $info = $code === 200 ? self::parseRelease((string) $body, $this->asset()) : ['version' => null, 'size' => null, 'published_at' => null];
        $info['repo'] = $this->repo() . '@' . $this->apiBase();
        return $info;
    }

    private function config(): array
    {
        return $this->cfg ?? (array) Config::get('app.android_app', []);
    }

    private function repo(): string
    {
        $repo = trim((string) ($this->config()['repo'] ?? ''));
        return preg_match('#^[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}$#', $repo) === 1 ? $repo : '';
    }

    private function apiBase(): string
    {
        $base = rtrim(trim((string) ($this->config()['api_base'] ?? '')), '/');
        return preg_match('#^https?://[A-Za-z0-9.:\[\]-]+(/[A-Za-z0-9._/-]*)?$#', $base) === 1 ? $base : 'https://api.github.com';
    }

    private function asset(): string
    {
        $asset = (string) ($this->config()['asset'] ?? 'PHCarPlay.apk');
        return preg_match('/^[A-Za-z0-9_.-]{1,80}\.apk$/', $asset) === 1 ? $asset : 'PHCarPlay.apk';
    }
}
