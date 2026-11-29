import sys, zipfile, struct, os

src, dst = sys.argv[1], sys.argv[2]

with zipfile.ZipFile(src, "r") as zin:
    items = [(info, zin.read(info.filename)) for info in zin.infolist()]

# Write uncompressed STORE entries with extra field padding so data offset is 4-byte aligned
with open(dst, "wb") as f:
    cd_entries = []
    for info, data in items:
        fn_bytes = info.filename.encode("utf-8")
        # For STORE (0), data size == compressed size == len(data)
        method = 0 if info.filename == "resources.arsc" else info.compress_type
        payload = data if method == 0 else None

        if method == 0:
            # Local header size before data = 30 + len(fn_bytes) + extra_len
            # We want current file offset + 30 + len(fn_bytes) + extra_len to be divisible by 4
            base = f.tell() + 30 + len(fn_bytes)
            pad = (4 - (base % 4)) % 4
            # Standard zip extra field block: 2-byte id + 2-byte size + pad bytes
            extra = struct.pack("<HH", 0x5555, pad) + (b"\x00" * pad)
            crc = zipfile.crc32(data) & 0xFFFFFFFF
            size = len(data)
            flags = 0x0800 # UTF-8
            local_header = struct.pack(
                "<IHHHHHIIIHH",
                0x04034B50, 20, flags, method, info.date_time[3] << 11 | info.date_time[4] << 5 | info.date_time[5] // 2,
                ((info.date_time[0] - 1980) << 9) | (info.date_time[1] << 5) | info.date_time[2],
                crc, size, size, len(fn_bytes), len(extra)
            )
            offset = f.tell()
            f.write(local_header + fn_bytes + extra + data)
            cd_entries.append((info, fn_bytes, extra, method, crc, size, size, flags, offset))
        else:
            # Re-compress normally via temp ZipFile in memory
            import io
            buf = io.BytesIO()
            with zipfile.ZipFile(buf, "w", compression=method) as ztmp:
                ztmp.writestr(info, data)
            # Extract compressed bytes from single-entry zip
            raw = buf.getvalue()
            c_method = struct.unpack_from("<H", raw, 8)[0]
            c_crc, c_csize, c_usize, c_fnlen, c_exlen = struct.unpack_from("<IIIHH", raw, 14)
            c_start = 30 + c_fnlen + c_exlen
            c_data = raw[c_start:c_start + c_csize]
            extra = b""
            offset = f.tell()
            local_header = struct.pack(
                "<IHHHHHIIIHH",
                0x04034B50, 20, 0x0800, c_method,
                (info.date_time[3] << 11) | (info.date_time[4] << 5) | (info.date_time[5] // 2),
                ((info.date_time[0] - 1980) << 9) | (info.date_time[1] << 5) | info.date_time[2],
                c_crc, c_csize, c_usize, len(fn_bytes), len(extra)
            )
            f.write(local_header + fn_bytes + extra + c_data)
            cd_entries.append((info, fn_bytes, extra, c_method, c_crc, c_csize, c_usize, 0x0800, offset))

    cd_start = f.tell()
    for info, fn_bytes, extra, method, crc, csize, usize, flags, offset in cd_entries:
        dos_time = (info.date_time[3] << 11) | (info.date_time[4] << 5) | (info.date_time[5] // 2)
        dos_date = ((info.date_time[0] - 1980) << 9) | (info.date_time[1] << 5) | info.date_time[2]
        cd_header = struct.pack(
            "<IHHHHHHIIIHHHHHII",
            0x02014B50, 45, 20, flags, method, dos_time, dos_date,
            crc, csize, usize, len(fn_bytes), len(extra), 0, 0, 0, 0, offset
        )
        f.write(cd_header + fn_bytes + extra)

    cd_size = f.tell() - cd_start
    eocd = struct.pack(
        "<IHHHHIIH",
        0x06054B50, 0, 0, len(cd_entries), len(cd_entries), cd_size, cd_start, 0
    )
    f.write(eocd)

print("Aligned APK written to:", dst)
