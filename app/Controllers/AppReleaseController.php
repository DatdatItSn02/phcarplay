<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\Request;
use App\Core\Response;
use App\Services\AppReleaseService;

/** Giai đoạn 19: GET /api/app/latest - bản ứng dụng Android mới nhất để tải (không cần đăng nhập). */
final class AppReleaseController
{
    private AppReleaseService $releases;

    public function __construct(AppReleaseService $releases)
    {
        $this->releases = $releases;
    }

    public function latest(Request $request): Response
    {
        // Không cần giới hạn tần suất: câu trả lời lấy từ bộ nhớ đệm chung, GitHub chỉ bị hỏi tối đa 30 phút một lần.
        return Response::ok(['android' => $this->releases->android()]);
    }
}
