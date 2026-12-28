using System.Collections.Generic;
using GamePlanner.Core.Json;

namespace GamePlanner.Core.Model
{
    /// <summary>
    /// Mapa. Mundo gerado por semente não tem imagem: use MapType procedural, que abre no dashboard e agrupa
    /// o conteúdo pelos locais (biomas).
    /// </summary>
    /// <summary>Retângulo em coordenadas de jogo.</summary>
    public sealed class MapBounds : IJsonWritable
    {
        public double MinX, MinY, MaxX, MaxY;

        public MapBounds(double minX, double minY, double maxX, double maxY)
        {
            MinX = minX; MinY = minY; MaxX = maxX; MaxY = maxY;
        }

        public void WriteJson(JsonWriter w) => w.BeginObject()
            .Name("minX").Value(MinX)
            .Name("minY").Value(MinY)
            .Name("maxX").Value(MaxX)
            .Name("maxY").Value(MaxY)
            .EndObject();
    }

    /// <summary>
    /// O que começa ligado ao abrir o mapa: tipos ("spawn" e tipos de local), categorias principais e entidades.
    /// </summary>
    public sealed class MapFilters : IJsonWritable
    {
        public List<string> Types = new List<string>();
        public List<string> Categories = new List<string>();
        public List<string> Entities = new List<string>();

        public void WriteJson(JsonWriter w) => w.BeginObject()
            .Field("types", Types)
            .Field("categories", Categories)
            .Field("entities", Entities)
            .EndObject();
    }

    public sealed class MapDoc : ContentDoc
    {
        public const string Procedural = "procedural";

        public string MapType = Procedural;
        public string DefaultView;
        public List<string> AvailableViews = new List<string>();

        /// <summary>Extensão do mundo. Sem ela o desenho cai num retângulo padrão de 1000 × 1000.</summary>
        public MapBounds Bounds;

        /// <summary>Zoom em que o mapa abre e o maior permitido. Nulos usam o padrão do site.</summary>
        public int? MinZoom;
        public int? MaxZoom;

        /// <summary>Nulo começa com tudo ligado, o que num mapa de milhares de pontos não dá para ler.</summary>
        public MapFilters DefaultFilters;

        /// <summary>Lado da grade do mundo, em unidades de jogo (a zona do Valheim é 64).</summary>
        public double? GridSize;

        /// <summary>Ids dos eventos de clima que o mapa oferece no filtro.</summary>
        public List<string> Weathers = new List<string>();

        public override string Resource => "maps";
        public override string Kind => ContentKinds.Map;

        protected override void WriteSpecific(JsonWriter w)
        {
            w.Field("mapType", MapType)
                .Field("defaultView", DefaultView)
                .Field("availableViews", AvailableViews)
                .Field("bounds", Bounds)
                .Field("gridSize", GridSize)
                .Field("weathers", Weathers);
            // Só no JSON quando preenchidos: quem não usa manda o mesmo documento de antes.
            if (MinZoom.HasValue) w.Field("minZoom", MinZoom);
            if (MaxZoom.HasValue) w.Field("maxZoom", MaxZoom);
            if (DefaultFilters != null) w.Field("defaultFilters", DefaultFilters);
        }
    }
}
