import argparse
import os
import zipfile


def split_to_zip_parts(input_path: str, chunk_mb: int = 80) -> None:
    if not os.path.exists(input_path):
        raise FileNotFoundError(input_path)

    chunk_size = chunk_mb * 1024 * 1024
    out_dir = os.path.dirname(input_path)
    base = os.path.basename(input_path)

    part = 1
    file_size = os.path.getsize(input_path)
    if file_size == 0:
        raise ValueError(f"Empty file: {input_path}")

    with open(input_path, "rb") as f:
        while True:
            chunk = f.read(chunk_size)
            if not chunk:
                break

            part_no = f"{part:03d}"
            part_zip = os.path.join(out_dir, f"{base}.part{part_no}.zip")
            member_name = f"{base}.part{part_no}"

            # Store chunk as-is (weights are already compressed).
            with zipfile.ZipFile(part_zip, "w", compression=zipfile.ZIP_STORED) as z:
                z.writestr(member_name, chunk)

            part += 1

    print(f"Done. Parts written for: {input_path}")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("input_path", help="Path to .pth file to split into zip parts")
    parser.add_argument("--chunk-mb", type=int, default=45, help="Target chunk size in MB (default 45 for GitHub <50MB)")
    args = parser.parse_args()
    split_to_zip_parts(args.input_path, chunk_mb=args.chunk_mb)


if __name__ == "__main__":
    main()

