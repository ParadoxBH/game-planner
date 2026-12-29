using System;
using System.Buffers.Binary;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Text.Json;

namespace GamePlanner.Farever.Source
{
    /// <summary>JSON binário do Heaps (HBSON), o formato das fases do jogo. Vira JSON comum; arquivo já em texto passa direto.</summary>
    public sealed class Hbson
    {
        private static readonly byte[] Magic = Encoding.ASCII.GetBytes("HBSON\0");

        private readonly byte[] _bytes;
        private readonly List<string> _strings = new List<string>();
        private int _at = Magic.Length;

        private Hbson(byte[] bytes) => _bytes = bytes;

        public static JsonElement Parse(byte[] bytes)
        {
            if (!bytes.AsSpan().StartsWith(Magic)) return JsonDocument.Parse(bytes).RootElement;
            var reader = new Hbson(bytes);
            using var json = new MemoryStream();
            try
            {
                using (var writer = new Utf8JsonWriter(json)) reader.Value(writer);
            }
            catch (Exception e) when (e is ArgumentException || e is IndexOutOfRangeException)
            {
                throw new InvalidDataException("HBSON terminou antes da hora.", e);
            }
            if (reader._at != bytes.Length) throw new InvalidDataException("HBSON com sobra no fim: o formato mudou.");
            return JsonDocument.Parse(json.ToArray()).RootElement;
        }

        private void Value(Utf8JsonWriter writer)
        {
            byte tag = _bytes[_at++];
            switch (tag)
            {
                case 0: writer.WriteNumberValue(0); break;
                case 1: writer.WriteNumberValue(_bytes[_at++]); break;
                case 2: writer.WriteNumberValue(Int()); break;
                case 3:
                    double number = BinaryPrimitives.ReadDoubleLittleEndian(_bytes.AsSpan(_at, 8));
                    _at += 8;
                    if (double.IsFinite(number)) writer.WriteNumberValue(number);
                    else writer.WriteNullValue();
                    break;
                case 4: writer.WriteBooleanValue(true); break;
                case 5: writer.WriteBooleanValue(false); break;
                case 6: writer.WriteNullValue(); break;
                case 7: Fields(writer, 0); break;
                case 8: Fields(writer, _bytes[_at++]); break;
                case 9: Fields(writer, Int()); break;
                case 10: writer.WriteStringValue(String()); break;
                case 11: Values(writer, 0); break;
                case 12: Values(writer, _bytes[_at++]); break;
                case 13: Values(writer, Int()); break;
                default: throw new InvalidDataException("HBSON com o tipo " + tag + ", desconhecido: o formato mudou.");
            }
        }

        private void Fields(Utf8JsonWriter writer, int count)
        {
            writer.WriteStartObject();
            for (int i = 0; i < count; i++)
            {
                writer.WritePropertyName(String());
                Value(writer);
            }
            writer.WriteEndObject();
        }

        private void Values(Utf8JsonWriter writer, int count)
        {
            writer.WriteStartArray();
            for (int i = 0; i < count; i++) Value(writer);
            writer.WriteEndArray();
        }

        private int Int()
        {
            int value = BinaryPrimitives.ReadInt32LittleEndian(_bytes.AsSpan(_at, 4));
            _at += 4;
            return value;
        }

        /// <summary>Os 2 bits altos dizem se o texto já apareceu (0, e o resto é o índice), é novo (1) ou é avulso (2).</summary>
        private string String()
        {
            uint head = (uint)Int();
            int size = (int)(head & 0x3fffffff);
            if (head >> 30 == 0) return _strings[size];
            string text = Encoding.UTF8.GetString(_bytes, _at, size);
            _at += size;
            if (head >> 30 == 1) _strings.Add(text);
            return text;
        }
    }
}
