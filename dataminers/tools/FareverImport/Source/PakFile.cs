using System;
using System.Collections.Generic;
using System.IO;
using System.Text;

namespace GamePlanner.Farever.Source
{
    /// <summary>
    /// Lê arquivos de dentro de um .pak do Heaps (o motor do Farever). Formato aberto e sem criptografia: cabeçalho
    /// com a árvore de pastas e, depois dele, os arquivos em sequência. Só leitura.
    /// </summary>
    public sealed class PakFile : IDisposable
    {
        private const byte Directory = 1;
        private const byte LongPosition = 2;

        private readonly string _path;
        private readonly FileStream _stream;
        private readonly Dictionary<string, (long Position, int Size)> _entries =
            new Dictionary<string, (long Position, int Size)>(StringComparer.OrdinalIgnoreCase);

        public PakFile(string path)
        {
            _path = path;
            _stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
            using var reader = new BinaryReader(_stream, Encoding.UTF8, leaveOpen: true);
            if (Encoding.ASCII.GetString(reader.ReadBytes(3)) != "PAK") throw new InvalidDataException(path + " não é um .pak do Heaps.");
            reader.ReadByte(); // versão
            int headerSize = reader.ReadInt32();
            reader.ReadInt32(); // tamanho dos dados
            Index(reader, "", headerSize);
        }

        public void Dispose() => _stream.Dispose();

        /// <summary>Caminhos na ordem do .pak.</summary>
        public IEnumerable<string> Entries => _entries.Keys;

        /// <summary>Nulo quando o arquivo não está no .pak.</summary>
        public byte[] Read(string entry)
        {
            if (!_entries.TryGetValue(entry, out (long Position, int Size) file)) return null;
            var content = new byte[file.Size];
            _stream.Position = file.Position;
            if (_stream.ReadAtLeast(content, file.Size, throwOnEndOfStream: false) != file.Size)
                throw new InvalidDataException(_path + " terminou antes de " + entry + ".");
            return content;
        }

        private void Index(BinaryReader reader, string folder, int headerSize)
        {
            string name = Encoding.UTF8.GetString(reader.ReadBytes(reader.ReadByte()));
            string path = folder.Length == 0 ? name : folder + "/" + name;
            byte flags = reader.ReadByte();
            if ((flags & Directory) != 0)
            {
                int count = reader.ReadInt32();
                for (int i = 0; i < count; i++) Index(reader, path, headerSize);
                return;
            }
            long position = (flags & LongPosition) != 0 ? (long)reader.ReadDouble() : reader.ReadInt32();
            int size = reader.ReadInt32();
            reader.ReadInt32(); // checksum
            _entries[path] = (headerSize + position, size);
        }
    }
}
