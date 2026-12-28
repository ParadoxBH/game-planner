using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;
using GamePlanner.Farever.Source;
using NetTopologySuite.Geometries;
using NetTopologySuite.Geometries.Utilities;

namespace GamePlanner.Farever.Mapping
{
    /// <summary>
    /// As zonas montadas a partir dos anéis soltos do MetaForge. "nescent-1", "nescent-2"... são da mesma zona, e um
    /// anel dentro de outro é buraco: o platô de Azuram encravado em Nescent aparece como buraco numa e pedaço na outra.
    /// </summary>
    public sealed class ZoneMap
    {
        /// <summary>
        /// Até onde um ponto fora de todas as fronteiras ainda conta para a zona mais próxima: ilhas e cavernas na
        /// costa ficam fora do contorno, que acompanha a terra. O mais distante hoje está a ~510.
        /// </summary>
        private const double MaxCoastDistance = 600;

        private static readonly GeometryFactory Factory = new GeometryFactory();

        /// <summary>Código da zona -> área, na ordem do MetaForge.</summary>
        public readonly List<KeyValuePair<string, Geometry>> Zones;

        public ZoneMap(IEnumerable<BorderRing> borders)
        {
            Zones = borders
                .GroupBy(ring => Regex.Replace(ring.Key, @"-\d+$", ""))
                .Select(group => KeyValuePair.Create(group.Key, Combine(group)))
                .ToList();
        }

        /// <summary>A zona que contém o ponto ou, fora de todas, a mais próxima; nulo se nenhuma está perto.</summary>
        public string Find(double x, double y, out bool inside)
        {
            Point point = Factory.CreatePoint(new Coordinate(x, y));
            KeyValuePair<string, Geometry> nearest = Zones.MinBy(zone => zone.Value.Distance(point));
            double distance = nearest.Value.Distance(point);
            inside = distance == 0;
            return distance <= MaxCoastDistance ? nearest.Key : null;
        }

        private static Geometry Combine(IEnumerable<BorderRing> rings)
        {
            Geometry area = Factory.CreatePolygon();
            foreach (BorderRing ring in rings)
            {
                List<Coordinate> points = ring.Points.Select(point => new Coordinate(point.X, point.Y)).ToList();
                if (!points[0].Equals2D(points[^1])) points.Add(points[0].Copy());
                // O contorno às vezes encosta em si mesmo, e a API recusa polígono inválido.
                area = area.SymmetricDifference(GeometryFixer.Fix(Factory.CreatePolygon(points.ToArray())));
            }
            return GeometryFixer.Fix(area);
        }
    }
}
