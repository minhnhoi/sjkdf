#!/usr/bin/env bash
# Tối ưu video intro cho web (giảm dung lượng + faststart, mượt 60fps)
# Cách dùng:
#   bash optimize-intro.sh path/to/original.mp4
# Kết quả:
#   public/intro.mp4         (H.264, 1280x720, ~4-8MB, faststart)
#   public/intro-poster.jpg  (khung hình đầu, dùng làm poster)
#
# 38MB @ 1080p là NGUYÊN NHÂN CHÍNH gây giật trên máy yếu.
# Sau khi encode lại, file thường chỉ còn 4-10MB và phát mượt.
set -e
IN="${1:-intro-original.mp4}"
OUT_DIR="$(dirname "$0")/../public"
mkdir -p "$OUT_DIR"

ffmpeg -y -i "$IN" \
  -vf "scale='min(1280,iw)':-2,fps=30" \
  -c:v libx264 -profile:v high -level 4.0 -pix_fmt yuv420p \
  -preset slow -crf 24 -maxrate 2500k -bufsize 5000k \
  -c:a aac -b:a 96k -ac 2 \
  -movflags +faststart \
  "$OUT_DIR/intro.mp4"

ffmpeg -y -ss 0.2 -i "$OUT_DIR/intro.mp4" -vframes 1 -q:v 3 "$OUT_DIR/intro-poster.jpg"

echo "✅ Xong. Kích thước:"
ls -lh "$OUT_DIR/intro.mp4" "$OUT_DIR/intro-poster.jpg"
