<?php
declare(strict_types=1);

// Giai đoạn 19: bản ứng dụng Android mới nhất trên GitHub Releases (nút "Tải ứng dụng Android").

use App\Core\FileCache;
use App\Services\AppReleaseService;

function arCache(): FileCache
{
    return new FileCache(sys_get_temp_dir() . '/carweb-ar-' . bin2hex(random_bytes(4)));
}

function arRelease(array $over = []): string
{
    return (string) json_encode($over + [
        'tag_name' => 'android-v1.2.1',
        'draft' => false,
        'prerelease' => false,
        'published_at' => '2026-12-03T01:02:03Z',
        'assets' => [['name' => 'PHCarPlay.apk', 'size' => 2100000], ['name' => 'khac.txt', 'size' => 5]],
    ]);
}

test('Tải ứng dụng: đọc đúng phiên bản, dung lượng, ngày từ GitHub', function () {
    $r = AppReleaseService::parseRelease(arRelease(), 'PHCarPlay.apk');
    assertSame('1.2.1', $r['version']);
    assertSame(2100000, $r['size']);
    assertSame('2026-12-03T01:02:03Z', $r['published_at']);
});

test('Tải ứng dụng: bỏ qua bản nháp, bản thử, thẻ lạ, thiếu tệp APK, JSON hỏng', function () {
    foreach ([
        arRelease(['draft' => true]),
        arRelease(['prerelease' => true]),
        arRelease(['tag_name' => 'v1.2.1']),
        arRelease(['tag_name' => 'android-v1.2.1<script>']),
        arRelease(['tag_name' => 'android-vabc']),
        arRelease(['assets' => [['name' => 'app-release.apk', 'size' => 1]]]),
        arRelease(['assets' => []]),
        '{hỏng',
        '',
    ] as $json) {
        assertSame(null, AppReleaseService::parseRelease($json, 'PHCarPlay.apk')['version'], $json);
    }
});

test('Tải ứng dụng: link cố định tới bản mới nhất; repo sai/để trống thì tắt', function () {
    $s = new AppReleaseService(arCache(), ['repo' => 'DatdatItSn02/phcarplay', 'asset' => 'PHCarPlay.apk'], function () { return [500, '']; });
    assertTrue($s->enabled());
    assertSame('https://github.com/DatdatItSn02/phcarplay/releases/latest/download/PHCarPlay.apk', $s->downloadUrl());
    foreach (['', 'khong-co-gach', 'a/b/c', 'a b/c', 'https://evil.test/x', '../x/y'] as $bad) {
        $off = new AppReleaseService(arCache(), ['repo' => $bad], function () { throw new RuntimeException('không được gọi'); });
        assertTrue(!$off->enabled(), $bad);
        $a = $off->android();
        assertSame(false, $a['enabled']);
        assertSame('', $a['url']);
    }
    $odd = new AppReleaseService(arCache(), ['repo' => 'a/b', 'asset' => '../../etc/passwd'], function () { return [500, '']; });
    assertSame('https://github.com/a/b/releases/latest/download/PHCarPlay.apk', $odd->downloadUrl());
});

test('Tải ứng dụng: hỏi GitHub một lần rồi dùng bộ nhớ đệm', function () {
    $calls = [];
    $cache = arCache();
    $t = function (string $url) use (&$calls) { $calls[] = $url; return [200, arRelease()]; };
    $s = new AppReleaseService($cache, ['repo' => 'DatdatItSn02/phcarplay'], $t);
    $a = $s->android();
    $b = (new AppReleaseService($cache, ['repo' => 'DatdatItSn02/phcarplay'], $t))->android();
    assertSame(1, count($calls));
    assertSame('https://api.github.com/repos/DatdatItSn02/phcarplay/releases/latest', $calls[0]);
    assertSame('1.2.1', $a['version']);
    assertSame($a, $b);
    assertSame(true, $a['enabled']);
    // đổi repo trong cấu hình thì không dùng thông tin đệm của repo cũ
    (new AppReleaseService($cache, ['repo' => 'khac/repo'], $t))->android();
    assertSame(2, count($calls));
});

test('Tải ứng dụng: GitHub lỗi / chưa phát hành (404) / mất mạng thì version null, nút tải vẫn có link', function () {
    foreach ([
        function () { return [404, '{"message":"Not Found"}']; },
        function () { return [403, '{"message":"API rate limit exceeded"}']; },
        function () { return [0, '']; },
        function () { throw new RuntimeException('mất mạng'); },
    ] as $t) {
        $a = (new AppReleaseService(arCache(), ['repo' => 'DatdatItSn02/phcarplay'], $t))->android();
        assertSame(true, $a['enabled']);
        assertSame(null, $a['version']);
        assertTrue(strpos($a['url'], '/releases/latest/download/PHCarPlay.apk') !== false);
    }
});

test('Tải ứng dụng: địa chỉ API GitHub đổi được khi kiểm thử, giá trị lạ thì về mặc định', function () {
    $seen = [];
    $t = function (string $url) use (&$seen) { $seen[] = $url; return [404, '']; };
    (new AppReleaseService(arCache(), ['repo' => 'a/b', 'api_base' => 'http://127.0.0.1:9/'], $t))->android();
    (new AppReleaseService(arCache(), ['repo' => 'a/b', 'api_base' => 'javascript:alert(1)'], $t))->android();
    (new AppReleaseService(arCache(), ['repo' => 'a/b'], $t))->android();
    assertSame('http://127.0.0.1:9/repos/a/b/releases/latest', $seen[0]);
    assertSame('https://api.github.com/repos/a/b/releases/latest', $seen[1]);
    assertSame('https://api.github.com/repos/a/b/releases/latest', $seen[2]);
});
