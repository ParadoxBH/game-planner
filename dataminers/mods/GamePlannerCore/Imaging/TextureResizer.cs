using System;
using UnityEngine;

namespace GamePlanner.Core.Imaging
{
    /// <summary>Redimensionamento na GPU (bilinear). Só na thread principal.</summary>
    public static class TextureResizer
    {
        /// <summary>Nova textura em width x height. Quem chama destrói o resultado.</summary>
        public static Texture2D Resize(Texture source, int width, int height)
        {
            return ReadableTexture.Copy(source, width, height, Vector2.one, Vector2.zero);
        }

        /// <summary>Reduz para o maior lado caber em maxSize, mantendo a proporção. Nunca amplia.</summary>
        public static Texture2D FitWithin(Texture source, int maxSize)
        {
            int width = source.width;
            int height = source.height;
            FitWithin(ref width, ref height, maxSize);
            return Resize(source, width, height);
        }

        /// <summary>
        /// Amplia pixel art por um fator inteiro, cada pixel virando um bloco factor x factor (vizinho mais
        /// próximo, na CPU). source precisa ser legível. Devolve textura nova; quem chama destrói as duas.
        /// </summary>
        public static Texture2D UpscaleNearest(Texture2D source, int factor)
        {
            if (factor < 2) throw new ArgumentOutOfRangeException(nameof(factor), "Fator precisa ser 2 ou mais");
            int w = source.width, h = source.height;
            Color32[] from = source.GetPixels32();
            var to = new Color32[w * factor * h * factor];
            int outWidth = w * factor;
            for (int y = 0; y < h * factor; y++)
            {
                int row = (y / factor) * w;
                int outRow = y * outWidth;
                for (int x = 0; x < outWidth; x++) to[outRow + x] = from[row + x / factor];
            }
            var result = new Texture2D(outWidth, h * factor, TextureFormat.RGBA32, false) { filterMode = FilterMode.Point };
            result.SetPixels32(to);
            result.Apply(false, false);
            return result;
        }

        /// <summary>Maior fator inteiro que deixa o maior lado em até targetSize; 1 quando já é grande.</summary>
        public static int PixelArtFactor(int width, int height, int targetSize)
        {
            int side = Mathf.Max(width, height);
            return targetSize <= 0 || side <= 0 ? 1 : Mathf.Max(1, targetSize / side);
        }

        /// <summary>Só a conta: ajusta width e height para caber em maxSize. maxSize &lt;= 0 não mexe.</summary>
        public static void FitWithin(ref int width, ref int height, int maxSize)
        {
            if (maxSize <= 0 || (width <= maxSize && height <= maxSize)) return;
            float factor = (float)maxSize / Mathf.Max(width, height);
            width = Mathf.Max(1, Mathf.RoundToInt(width * factor));
            height = Mathf.Max(1, Mathf.RoundToInt(height * factor));
        }
    }
}
