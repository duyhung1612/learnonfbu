-- Xóa lớp mẫu TA-K12 (giữ nguyên tài khoản học sinh và đề thi, bỏ gán lớp TA-K12)
DELETE FROM "Class" WHERE "code" = 'TA-K12';
