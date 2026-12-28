using System;
using System.IO;
using System.Text;

namespace GamePlanner.Farever.Source
{
    /// <summary>
    /// Lê um arquivo de dentro de um .pak do Heaps (o motor do Farever). Formato aberto e sem criptografia: cabeçalho
    /// com a árvore de pastas e, depois dele, os arquivos em sequência. Só leitura.
    /// </summary>
    public static class PakFile
    {
        private const byte Directory = 1;
        private const byte LongPosition = 2;

        public static byte[] Read(string pakPath, string entry)
        {
            using FileStream stream = new FileStream(pakPath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
            using var reader = new BinaryReader(stream, Encoding.UTF8);
            if (Encoding.ASCII.GetString(reader.ReadBytes(3)) != "PAK") throw new InvalidDataException(pakPath + " não é um .pak do Heaps.");
            reader.ReadByte(); // versão
            int headerSize = reader.ReadInt32();
            reader.ReadInt32(); // tamanho dos dados
            if (!Find(reader, "", entry, out long position, out int size))
                throw new InvalidDataException(entry + " não está em " + pakPath + ".");
            stream.Position = headerSize + position;
            byte[] content = reader.ReadBytes(size);
            if (content.Length != size) throw new InvalidDataException(pakPath + " terminou antes de " + entry + ".");
            return content;
        }

        private static bool Find(BinaryReader reader, string folder, string wanted, out long position, out int size)
        {
            position = 0;
            size = 0;
            string name = Encoding.UTF8.GetString(reader.ReadBytes(reader.ReadByte()));
            string path = folder.Length == 0 ? name : folder + "/" + name;
            byte flags = reader.ReadByte();
            if ((flags & Directory) != 0)
            {
                int count = reader.ReadInt32();
                for (int i = 0; i < count; i++)
                    if (Find(reader, path, wanted, out position, out size)) return true;
                return false;
            }
            position = (flags & LongPosition) != 0 ? (long)reader.ReadDouble() : reader.ReadInt32();
            size = reader.ReadInt32();
            reader.ReadInt32(); // checksum
            return path.Equals(wanted, StringComparison.OrdinalIgnoreCase);
        }
    }
}
