using System;
using System.Buffers.Binary;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Text;
using System.Text.Json;
using BCnEncoder.Decoder;
using BCnEncoder.Shared;

namespace GamePlanner.Farever.Source
{
    /// <summary>
    /// Retratos de itens e criaturas (res.pak, UI/Portraits), em PNG. No .pak eles têm nome .png, mas são DDS em BC7.
    /// </summary>
    public sealed class Portraits : IDisposable
    {
        private const string Folder = "UI/Portraits/";
        private const int HeaderSize = 148; // DDS com a extensão DX10
        private const int Bc7 = 98;

        private readonly PakFile _pak;
        private readonly Dictionary<string, byte[]> _images;

        /// <summary>images: onde os PNG ficam, pela chave que vai no IconImage do documento.</summary>
        public Portraits(string gameFolder, Dictionary<string, byte[]> images)
        {
            _pak = new PakFile(Path.Combine(gameFolder, "res.pak"));
            _images = images;
        }

        public void Dispose() => _pak.Dispose();

        /// <summary>Chave da imagem da linha (coluna gfx); nulo se ela não tem retrato, só um quadro de atlas ou nada.</summary>
        public string Of(JsonElement line)
        {
            string file = line.Get("gfx")?.Text("file");
            if (file == null || !file.StartsWith(Folder, StringComparison.OrdinalIgnoreCase)) return null;
            string key = file.Substring(Folder.Length).Replace(".prefab", "").Replace(".png", "");
            if (_images.ContainsKey(key)) return key;
            byte[] dds = _pak.Read(file);
            if (dds == null) return null;
            _images[key] = ToPng(dds, file);
            return key;
        }

        private static byte[] ToPng(byte[] dds, string file)
        {
            if (dds.Length < HeaderSize || Encoding.ASCII.GetString(dds, 84, 4) != "DX10" ||
                BinaryPrimitives.ReadInt32LittleEndian(dds.AsSpan(128)) != Bc7)
                throw new InvalidDataException(file + " não está em BC7: o jogo mudou o formato dos retratos.");
            int height = BinaryPrimitives.ReadInt32LittleEndian(dds.AsSpan(12));
            int width = BinaryPrimitives.ReadInt32LittleEndian(dds.AsSpan(16));
            int size = (width + 3) / 4 * ((height + 3) / 4) * 16;
            ColorRgba32[] pixels = new BcDecoder().DecodeRaw(dds.AsSpan(HeaderSize, size).ToArray(), width, height, CompressionFormat.Bc7);
            return Png(pixels, width, height);
        }

        private static byte[] Png(ColorRgba32[] pixels, int width, int height)
        {
            var raw = new byte[(width * 4 + 1) * height];
            int at = 0;
            for (int y = 0; y < height; y++)
            {
                raw[at++] = 0; // linha sem filtro
                for (int x = 0; x < width; x++)
                {
                    ColorRgba32 pixel = pixels[y * width + x];
                    raw[at++] = pixel.r;
                    raw[at++] = pixel.g;
                    raw[at++] = pixel.b;
                    raw[at++] = pixel.a;
                }
            }

            using var data = new MemoryStream();
            using (var zlib = new ZLibStream(data, CompressionLevel.Optimal, leaveOpen: true)) zlib.Write(raw);

            var header = new byte[13];
            BinaryPrimitives.WriteInt32BigEndian(header, width);
            BinaryPrimitives.WriteInt32BigEndian(header.AsSpan(4), height);
            header[8] = 8; // bits por canal
            header[9] = 6; // RGBA

            using var png = new MemoryStream();
            png.Write(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A });
            Chunk(png, "IHDR", header);
            Chunk(png, "IDAT", data.ToArray());
            Chunk(png, "IEND", Array.Empty<byte>());
            return png.ToArray();
        }

        private static void Chunk(Stream png, string type, byte[] data)
        {
            var body = new byte[data.Length + 4];
            Encoding.ASCII.GetBytes(type, body);
            data.CopyTo(body, 4);
            var number = new byte[4];
            BinaryPrimitives.WriteInt32BigEndian(number, data.Length);
            png.Write(number);
            png.Write(body);
            BinaryPrimitives.WriteUInt32BigEndian(number, Crc(body));
            png.Write(number);
        }

        private static uint Crc(byte[] data)
        {
            uint crc = 0xFFFFFFFF;
            foreach (byte value in data)
            {
                crc ^= value;
                for (int bit = 0; bit < 8; bit++) crc = (crc & 1) != 0 ? crc >> 1 ^ 0xEDB88320 : crc >> 1;
            }
            return ~crc;
        }
    }
}
