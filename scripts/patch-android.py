"""Menyesuaikan proyek Android hasil 'cap add' sebelum di-build."""
import os
import re
import sys
from pathlib import Path


def patch(path: str, pattern: str, replacement: str) -> None:
    """Mengganti satu pola; menghentikan build bila pola tidak ditemukan."""
    file = Path(path)
    text, count = re.subn(pattern, replacement, file.read_text(encoding="utf-8"), count=1)
    if count != 1:
        sys.exit(f"Gagal patch {path}: pola '{pattern}' tidak ditemukan")
    file.write_text(text, encoding="utf-8")


def main() -> None:
    manifest = "android/app/src/main/AndroidManifest.xml"
    # Izinkan endpoint http:// (misalnya 9router di jaringan lokal)
    patch(manifest, r"<application", '<application\n        android:usesCleartextTraffic="true"')
    # Cegah API key ikut tercadangkan ke cloud
    patch(manifest, r'android:allowBackup="true"', 'android:allowBackup="false"')

    # Nomor versi naik otomatis mengikuti nomor run GitHub Actions
    run = os.environ.get("GITHUB_RUN_NUMBER", "1")
    gradle = "android/app/build.gradle"
    patch(gradle, r"versionCode \d+", f"versionCode {run}")
    patch(gradle, r'versionName "[^"]*"', f'versionName "1.0.{run}"')


if __name__ == "__main__":
    main()
