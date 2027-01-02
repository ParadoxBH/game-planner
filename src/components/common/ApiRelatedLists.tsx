import { Stack, Typography } from "@mui/material";
import { useParams } from "react-router-dom";
import type {
  CollectionGroupDocument,
  Drop,
  EntityDocument,
  RedemptionCodeDocument,
  Reference,
} from "../../api/content";
import { contentRoute, currentMedia, resolvedFrom, sameTarget, type ReferenceIndex } from "../../api/references";
import { formatAmount, formatChance, formatDate, formatRange, isoDate } from "../../utils/format";
import { ContentChip } from "./ContentChip";
import { ContentLabel } from "./ContentLabel";
import { ContentIcon } from "./ContentIcon";
import { DataCard } from "./DataCard";
import { DataChip } from "./DataChip";

function dropLabel({ amount, maxAmount, chance, condition }: Drop): string {
  return [`${formatRange(amount, maxAmount)}x`, formatChance(chance), condition].filter(Boolean).join(" · ");
}

/** Entidades que dropam o alvo, com a quantidade e a chance de cada entrada. */
export function ApiDroppedBy({ entities, target }: { entities: EntityDocument[]; target: Reference }) {
  const { gameId = "" } = useParams<{ gameId: string }>();

  return (
    <Stack spacing={1}>
      {entities.map((entity) => (
        <DataCard
          key={entity.extId}
          to={contentRoute(gameId, "entity", entity.extId)}
          sx={{ p: 1.5, gap: 2 }}
        >
          <ContentChip
            target={{ kind: "entity", extId: entity.extId }}
            resolved={resolvedFrom("entity", entity)}
            size="medium"
            disableLink
          />
          <Stack spacing={0.5} sx={{ minWidth: 0 }}>
            <Typography variant="body2" fontWeight={700}>
              {entity.name}
            </Typography>
            <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
              {entity.drops
                .filter((drop) => sameTarget(drop.target, target))
                .map((drop, index) => (
                  <DataChip key={index} label={dropLabel(drop)} />
                ))}
            </Stack>
          </Stack>
        </DataCard>
      ))}
    </Stack>
  );
}

/** Entidades que exigem o alvo para serem coletadas. */
export function ApiRequiredBy({ entities, target }: { entities: EntityDocument[]; target: Reference }) {
  return (
    <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap sx={{ pt: 0.5 }}>
      {entities.map((entity) => {
        const requirement = entity.requirements.find((candidate) => sameTarget(candidate.target, target));
        return (
          <ContentChip
            key={entity.extId}
            target={{ kind: "entity", extId: entity.extId }}
            resolved={resolvedFrom("entity", entity)}
            amount={requirement?.amount}
            notConsumed={requirement?.notConsumed}
          />
        );
      })}
    </Stack>
  );
}

/** Códigos de resgate que dão o alvo, com validade. */
export function ApiRewardCodes({ codes, target }: { codes: RedemptionCodeDocument[]; target: Reference }) {
  const { gameId = "" } = useParams<{ gameId: string }>();
  const today = isoDate();

  return (
    <Stack spacing={1}>
      {codes.map((code) => {
        const reward = code.rewards.find((candidate) => sameTarget(candidate.target, target));
        const expired = code.expiresOn !== null && code.expiresOn < today;
        return (
          <DataCard
            key={code.extId}
            to={contentRoute(gameId, "redemption_code", code.extId)}
            sx={{ p: 1.5, gap: 1, justifyContent: "space-between" }}
          >
            <Stack>
              <Typography variant="body2" fontWeight={700} fontFamily="monospace">
                {code.extId}
              </Typography>
              <Typography variant="caption" color={expired ? "error" : "text.secondary"}>
                {code.expiresOn ? `${expired ? "Expirou" : "Expira"} em ${formatDate(code.expiresOn)}` : "Sem validade"}
              </Typography>
            </Stack>
            {reward && <DataChip label={`${formatAmount(reward.amount)}x`} />}
          </DataCard>
        );
      })}
    </Stack>
  );
}

/** Grupos de coleção de que o conteúdo faz parte. */
export function ApiCollectionGroups({ groups, references }: { groups: CollectionGroupDocument[]; references: ReferenceIndex }) {
  const { gameId = "" } = useParams<{ gameId: string }>();

  return (
    <Stack spacing={1}>
      {groups.map((group) => (
        <DataCard
          key={group.extId}
          to={group.collections[0] ? contentRoute(gameId, "collection", group.collections[0]) : null}
          sx={{ p: 1.5, gap: 1.5 }}
        >
          {/* O ícone do grupo; sem ele, o do conjunto. */}
          <ContentIcon
            mediaId={
              currentMedia(group.media, "icon") ??
              (group.collections[0] ? references.find({ kind: "collection", extId: group.collections[0] })?.iconMediaId : null)
            }
            kind="collection"
            alt={group.name}
            size={32}
          />
          <Stack alignItems={"start"} flex={1}>
            <Typography variant="body2" fontWeight={700}>
              {group.name}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {group.collections.map((id) => references.name({ kind: "collection", extId: id })).join(", ")}
            </Typography>
          </Stack>
        </DataCard>
      ))}
    </Stack>
  );
}

/** Variantes do conteúdo, com nome: muitas dividem o mesmo ícone, ex.: as fórmulas do Farever. */
export function ApiVariants({ kind, variants }: { kind: "item" | "entity"; variants: (EntityDocument | { extId: string; name: string; level: number | null; media: EntityDocument["media"] })[] }) {
  return (
    <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ pt: 0.5 }}>
      {variants.map((variant) => (
        <ContentLabel
          key={variant.extId}
          target={{ kind, extId: variant.extId }}
          resolved={resolvedFrom(kind, variant)}
          level={variant.level}
          variant="outlined"
        />
      ))}
    </Stack>
  );
}
