import { useMemo } from "react";
import { CircularProgress, Typography } from "@mui/material";
import { Bolt, Map as MapIcon } from "@mui/icons-material";
import type { ItemDocument, ItemRelated, Reference } from "../../api/content";
import { ReferenceIndex } from "../../api/references";
import { useContentDetails } from "../../api/useContent";
import { ApiDroppedBy } from "../common/ApiRelatedLists";
import { DetainItem } from "../common/DetainItem";
import { SpawnPointsByMap } from "../common/SpawnPointsByMap";

/**
 * De onde sai o item-base de uma variante que não tem fonte própria, ex.: a fórmula que vem do sorteio da receita
 * aleatória. O título diz de quem são as fontes, porque o que cai é o item-base.
 */
export function BaseItemSources({ gameId, baseId }: { gameId: string; baseId: string }) {
  const details = useContentDetails<ItemDocument, ItemRelated>(gameId, "items", baseId);
  const references = useMemo(() => new ReferenceIndex(details.data?.references), [details.data]);

  if (details.isPending) return <CircularProgress size={24} sx={{ m: 2 }} />;
  if (details.isError) {
    return (
      <Typography variant="body2" color="error" sx={{ p: 2 }}>
        Não foi possível carregar onde conseguir: {details.error.message}
      </Typography>
    );
  }

  const { document: base, related } = details.data;
  const target: Reference = { kind: "item", extId: base.extId };
  return (
    <>
      {related.dropPoints.content.length > 0 && (
        <SpawnPointsByMap
          startIcon={<MapIcon color="primary" />}
          label={`Locais de drop de ${base.name}`}
          relation="drops"
          count={related.dropPoints.total}
          points={related.dropPoints.content}
          filter={{ param: "item", value: base.extId }}
          references={references}
        />
      )}
      {related.droppedBy.content.length > 0 && (
        <DetainItem startIcon={<Bolt color="primary" />} label={`Quem dropa ${base.name}`} count={related.droppedBy.total}>
          <ApiDroppedBy entities={related.droppedBy.content} target={target} />
        </DetainItem>
      )}
    </>
  );
}
