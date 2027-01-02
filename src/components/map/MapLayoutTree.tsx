import { useState } from "react";
import { Box, List, Stack } from "@mui/material";
import type { LayoutNode } from "../../domain/mapLayout/layout";
import { OTHERS_ID } from "../../domain/mapLayout/layout";
import { ContentIcon } from "../common/ContentIcon";
import { listRowSx } from "../../theme/listRowSx";
import { EntityTiles, type FilterEntity } from "./MapFilterDrawer";
import { MapFilterDrawerItem } from "./MapFilterDrawerItem";

/** O layout já resolvido para o mapa aberto: os ocupantes de cada nó e os que não couberam. */
export interface LayoutFilter {
  nodes: LayoutNode[];
  entitiesByNode: Map<string, Record<string, FilterEntity>>;
  others: Record<string, FilterEntity>;
}

interface MapLayoutTreeProps {
  layout: LayoutFilter;
  visibleEntities: string[];
  setVisibleEntities: (entities: string[]) => void;
}

/** Ids de ocupante do nó e de todos os descendentes. */
function subtreeEntities(node: LayoutNode, layout: LayoutFilter): string[] {
  return [
    ...Object.keys(layout.entitiesByNode.get(node.id) ?? {}),
    ...node.children.flatMap((child) => subtreeEntities(child, layout)),
  ];
}

/**
 * O filtro "Categorias e ocupantes" quando o jogo tem layout: a árvore do admin, com checkbox por nó
 * (com algo ligado abaixo, desliga tudo; sem nada, liga tudo) e os ícones de cada grupo. Nó sem nada neste mapa some.
 */
export function MapLayoutTree({ layout, visibleEntities, setVisibleEntities }: MapLayoutTreeProps) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const toggleMany = (ids: string[]) => {
    const anyOn = ids.some((id) => visibleEntities.includes(id));
    setVisibleEntities(
      anyOn ? visibleEntities.filter((id) => !ids.includes(id)) : Array.from(new Set([...visibleEntities, ...ids])),
    );
  };
  const toggleOne = (id: string) =>
    setVisibleEntities(visibleEntities.includes(id) ? visibleEntities.filter((other) => other !== id) : [...visibleEntities, id]);

  const renderNode = (node: LayoutNode, depth: number, index: number) => {
    const ids = subtreeEntities(node, layout);
    if (ids.length === 0) return null;
    const own = layout.entitiesByNode.get(node.id) ?? {};
    const children = node.children.map((child, childIndex) => renderNode(child, depth + 1, childIndex)).filter(Boolean);
    const hasBody = children.length > 0 || Object.keys(own).length > 0;
    return (
      <MapFilterDrawerItem
        key={node.id}
        label={node.label}
        icon={node.iconMediaId ? <ContentIcon mediaId={node.iconMediaId} kind="category" alt={node.label} size={18} /> : undefined}
        chip={ids.length}
        max={ids.length}
        count={ids.filter((id) => visibleEntities.includes(id)).length}
        isExpanded={!!expanded[node.id]}
        onExpand={() => setExpanded((previous) => ({ ...previous, [node.id]: !previous[node.id] }))}
        onClick={() => toggleMany(ids)}
        sx={depth === 0 ? listRowSx({ index }) : undefined}
      >
        {hasBody ? (
          <Box sx={{ pl: 1.5 }}>
            {children.length > 0 && (
              <List dense disablePadding>
                {children}
              </List>
            )}
            {Object.keys(own).length > 0 && <EntityTiles entities={own} visibleEntities={visibleEntities} onToggle={toggleOne} />}
          </Box>
        ) : undefined}
      </MapFilterDrawerItem>
    );
  };

  const others = Object.keys(layout.others);
  return (
    <List dense disablePadding>
      {layout.nodes.map((node, index) => renderNode(node, 0, index))}
      {others.length > 0 && (
        <MapFilterDrawerItem
          key={OTHERS_ID}
          label="Outros"
          chip={others.length}
          max={others.length}
          count={others.filter((id) => visibleEntities.includes(id)).length}
          isExpanded={!!expanded[OTHERS_ID]}
          onExpand={() => setExpanded((previous) => ({ ...previous, [OTHERS_ID]: !previous[OTHERS_ID] }))}
          onClick={() => toggleMany(others)}
          sx={[listRowSx({ index: layout.nodes.length }), { fontStyle: "italic" }]}
        >
          <Stack>
            <EntityTiles entities={layout.others} visibleEntities={visibleEntities} onToggle={toggleOne} />
          </Stack>
        </MapFilterDrawerItem>
      )}
    </List>
  );
}
