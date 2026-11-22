import React, { useMemo, useState } from "react";
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Checkbox,
  Chip,
  Divider,
  FormControlLabel,
  IconButton,
  List,
  ListItemButton,
  ListItemText,
  Menu,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import DragIndicatorIcon from "@mui/icons-material/DragIndicator";
import AutoFixHighIcon from "@mui/icons-material/AutoFixHigh";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import CloseIcon from "@mui/icons-material/Close";
import type { CategoryDocument, EventDocument } from "../../api/content";
import { MAX_PAGE_SIZE } from "../../api/content";
import { useAttributeDefinitions, useContentList, useRarities } from "../../api/useContent";
import type { MapLayoutDraft, PreviewOccupant } from "./useMapLayoutDraft";
import { useUploadMedia } from "../../api/useMedia";
import {
  flattenNodes,
  newNodeId,
  placeOccupants,
  type LayoutMatch,
  type LayoutNode,
  type LayoutRef,
  type LayoutRule,
} from "../../domain/mapLayout/layout";
import { appendNode, containsNode, findNode, moveNodeTo, removeNode, updateNode, type DropPosition } from "../../domain/mapLayout/treeOps";
import { ApiContentSelector } from "../common/ApiContentSelector";
import { ContentIcon } from "../common/ContentIcon";
import { IconUploadField } from "../common/IconUploadField";
import { LAYOUT_MACROS, type LayoutMacro } from "./layoutMacros";


const RULE_LABELS: Record<LayoutRule["type"], string> = {
  category: "Categoria",
  level: "Faixa de nível",
  rarity: "Raridade",
  attribute: "Atributo",
  event: "Evento",
  kind: "Tipo (item/entidade)",
};

function emptyRule(type: LayoutRule["type"]): LayoutRule {
  switch (type) {
    case "level":
      return { type, min: null, max: null };
    case "attribute":
      return { type, key: "", values: [], min: null, max: null };
    case "kind":
      return { type, values: ["item"] };
    default:
      return { type, values: [] };
  }
}

const emptyMatch = (): LayoutMatch => ({ rules: [], include: [], exclude: [] });

interface MapLayoutPanelProps {
  gameId: string;
  draft: MapLayoutDraft;
  /** Ocupantes usados na pré-visualização (um por ext id) e o nome de onde vieram. */
  occupants: PreviewOccupant[];
  previewName: string;
  /** Controle para escolher de qual mapa vêm os ocupantes da pré-visualização (nas configurações do jogo). */
  previewControl?: React.ReactNode;
  /** Mapa que usa o layout do jogo: leva para editar o padrão nas configurações do jogo. */
  onEditDefault?: () => void;
}

/**
 * Editor do layout do filtro do mapa. No "Editar mapa" é o layout só daquele mapa (ou o aviso de que ele usa o do
 * jogo); nas configurações do jogo, o padrão. A árvore se organiza arrastando; o nó escolhido se edita à direita;
 * embaixo, o que ficou de fora ("Outros") com os ocupantes da pré-visualização.
 */
export function MapLayoutPanel({ gameId, draft, occupants, previewName, previewControl, onEditDefault }: MapLayoutPanelProps) {
  const { nodes, change, selectedId, setSelectedId } = draft;
  const defaultNodes = draft.defaultLayout?.nodes;
  const shown = useMemo(() => (draft.editing ? nodes : (defaultNodes ?? [])), [draft.editing, nodes, defaultNodes]);
  const selected = draft.editing ? findNode(nodes, selectedId) : null;
  const placement = useMemo(() => placeOccupants(shown, occupants), [shown, occupants]);

  const add = (group: boolean) => {
    const node: LayoutNode = { id: newNodeId(), label: group ? "Novo grupo" : "Nova seção", match: group ? emptyMatch() : null, children: [] };
    change(appendNode(nodes, null, node));
    setSelectedId(node.id);
  };
  const edit = (patch: Partial<LayoutNode>) => selected && change(updateNode(nodes, selected.id, (node) => ({ ...node, ...patch })));
  const editMatch = (patch: Partial<LayoutMatch>) => selected && edit({ match: { ...(selected.match ?? emptyMatch()), ...patch } });

  if (draft.loading) return null;

  const header = draft.isDefault ? (
    <Stack direction="row" spacing={2} alignItems="center" flexWrap="wrap" useFlexGap>
      <Typography variant="body2" color="text.secondary" sx={{ flexGrow: 1 }}>
        Layout padrão do filtro "Categorias e ocupantes": vale para todo mapa sem layout próprio. Sem layout, o filtro agrupa
        por categoria.
      </Typography>
      {draft.saved && (
        <Button size="small" color="error" onClick={draft.remove} disabled={draft.removing}>
          Apagar layout do jogo
        </Button>
      )}
    </Stack>
  ) : draft.editing ? (
    <Stack direction="row" spacing={2} alignItems="center" flexWrap="wrap" useFlexGap>
      <Typography variant="body2" color="text.secondary" sx={{ flexGrow: 1 }}>
        Layout só deste mapa: o padrão do jogo não vale aqui.
      </Typography>
      <Button size="small" color="error" onClick={draft.remove} disabled={draft.removing}>
        Voltar ao padrão do jogo
      </Button>
    </Stack>
  ) : (
    <Alert
      severity="info"
      action={
        <Stack direction="row" spacing={1}>
          {onEditDefault && (
            <Button size="small" color="inherit" onClick={onEditDefault}>
              Editar padrão
            </Button>
          )}
          <Button size="small" variant="outlined" color="inherit" onClick={draft.start}>
            Criar layout para este mapa
          </Button>
        </Stack>
      }
    >
      {draft.defaultLayout ? "Este mapa usa o layout padrão do jogo." : "O jogo não tem layout padrão: o filtro deste mapa agrupa por categoria."}
    </Alert>
  );

  return (
    <Stack spacing={2}>
      {header}
      {draft.error && <Alert severity="error">{draft.error}</Alert>}
      {previewControl}

      <Stack direction={{ xs: "column", md: "row" }} spacing={2} alignItems="stretch">
        <Box sx={{ width: { md: 300 }, flexShrink: 0 }}>
          {draft.editing && (
            <Stack direction="row" spacing={1} sx={{ mb: 1 }}>
              <Button size="small" startIcon={<AddIcon />} onClick={() => add(false)}>
                Nova seção
              </Button>
              <Button size="small" startIcon={<AddIcon />} onClick={() => add(true)}>
                Novo grupo
              </Button>
            </Stack>
          )}
          <LayoutTreeEditor
            nodes={shown}
            counts={placement.byNode}
            selectedId={draft.editing ? selectedId : null}
            onSelect={draft.editing ? setSelectedId : undefined}
            onChange={draft.editing ? change : undefined}
          />
          {draft.editing && shown.length > 0 && (
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
              Arraste para reordenar; solte no meio de um nó para pôr dentro dele.
            </Typography>
          )}
        </Box>

        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
          {selected ? (
            <NodeForm
              key={selected.id}
              gameId={gameId}
              node={selected}
              count={placement.byNode.get(selected.id)?.length ?? 0}
              onChange={edit}
              onChangeMatch={editMatch}
              onAddChildren={(created) => change(created.reduce((tree, node) => appendNode(tree, selected.id, node), nodes))}
            />
          ) : draft.editing ? (
            <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>
              Escolha um nó para editar. Seção só organiza (deixa passar tudo para dentro); grupo diz o que entra nele por
              regras ou escolhendo itens à mão. Cada ocupante fica no grupo mais fundo que o aceita, o primeiro na ordem;
              quem não cabe em nenhum vai para "Outros".
            </Typography>
          ) : null}
        </Box>
      </Stack>

      <Divider />
      <Box>
        <Typography variant="subtitle2">Outros ({placement.others.length})</Typography>
        <Typography variant="caption" color="text.secondary">
          Ocupantes de {previewName} que não caíram em nenhum grupo. Regra de atributo novo só mostra o efeito depois de
          salvar (o mapa passa a trazer esse atributo).
        </Typography>
        <Stack direction="row" flexWrap="wrap" gap={0.5} sx={{ mt: 1, maxHeight: 120, overflowY: "auto" }}>
          {placement.others.slice(0, 200).map((occupant) => (
            <Chip
              key={`${occupant.kind}:${occupant.extId}`}
              size="small"
              label={occupant.name ?? occupant.extId}
              icon={<ContentIcon mediaId={occupant.iconMediaId} kind={occupant.kind ?? "item"} alt="" size={16} />}
            />
          ))}
        </Stack>
      </Box>
      {draft.editing && (
        <Typography variant="caption" color="text.secondary">
          {flattenNodes(nodes).length} nó(s){draft.saved?.updatedBy ? ` · gravado por ${draft.saved.updatedBy}` : ""}
        </Typography>
      )}
    </Stack>
  );
}

interface LayoutTreeEditorProps {
  nodes: LayoutNode[];
  /** Ocupantes direto em cada nó; a contagem da linha soma a subárvore. */
  counts: Map<string, unknown[]>;
  selectedId: string | null;
  /** Sem estes, a árvore é só leitura (mapa usando o layout do jogo). */
  onSelect?: (id: string) => void;
  onChange?: (nodes: LayoutNode[]) => void;
}

type DropTarget = { id: string | null; position: DropPosition };

/** Antes, dentro ou depois, pela altura do cursor na linha: quarto de cima, meio, quarto de baixo. */
function positionIn(event: React.DragEvent<HTMLElement>): DropPosition {
  const box = event.currentTarget.getBoundingClientRect();
  const ratio = (event.clientY - box.top) / box.height;
  return ratio < 0.25 ? "before" : ratio > 0.75 ? "after" : "inside";
}

/** A árvore do layout: arrasta e solta para organizar, lixeira em cada linha para apagar na hora. */
function LayoutTreeEditor({ nodes, counts, selectedId, onSelect, onChange }: LayoutTreeEditorProps) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [target, setTarget] = useState<DropTarget | null>(null);
  const editable = Boolean(onChange);

  const subtreeCount = (node: LayoutNode): number =>
    (counts.get(node.id)?.length ?? 0) + node.children.reduce((sum, child) => sum + subtreeCount(child), 0);

  const finishDrag = () => {
    setDragId(null);
    setTarget(null);
  };
  const drop = (event: React.DragEvent, id: string | null, position: DropPosition) => {
    event.preventDefault();
    event.stopPropagation();
    if (dragId && onChange) onChange(moveNodeTo(nodes, dragId, id, position));
    finishDrag();
  };

  const renderTree = (list: LayoutNode[], depth: number): React.ReactNode =>
    list.map((node) => {
      const here = target?.id === node.id ? target.position : null;
      const invalid = dragId !== null && containsNode(nodes, dragId, node.id);
      return (
        <Box key={node.id}>
          <Box
            draggable={editable}
            onDragStart={(event) => {
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData("text/plain", node.id);
              setDragId(node.id);
            }}
            onDragEnd={finishDrag}
            onDragOver={(event) => {
              if (!dragId || invalid) return;
              event.preventDefault();
              event.stopPropagation();
              const position = positionIn(event);
              if (target?.id !== node.id || target.position !== position) setTarget({ id: node.id, position });
            }}
            onDrop={(event) => (invalid ? finishDrag() : drop(event, node.id, positionIn(event)))}
            sx={{
              borderTop: 2,
              borderBottom: 2,
              borderColor: "transparent",
              ...(here === "before" && { borderTopColor: "primary.main" }),
              ...(here === "after" && { borderBottomColor: "primary.main" }),
              opacity: dragId === node.id ? 0.4 : 1,
            }}
          >
            <ListItemButton
              selected={node.id === selectedId || here === "inside"}
              onClick={onSelect ? () => onSelect(node.id) : undefined}
              disableRipple={!onSelect}
              sx={{ pl: 1 + depth * 2, py: 0.25, borderRadius: 1, cursor: editable ? "grab" : "default" }}
            >
              {editable && <DragIndicatorIcon fontSize="small" sx={{ mr: 0.5, color: "text.disabled" }} />}
              {node.iconMediaId && (
                <Box sx={{ mr: 1, display: "flex" }}>
                  <ContentIcon mediaId={node.iconMediaId} kind="category" alt={node.label} size={18} />
                </Box>
              )}
              <ListItemText
                primary={node.label}
                secondary={node.match ? null : "seção"}
                primaryTypographyProps={{ fontSize: 13, fontWeight: node.match ? 400 : 700 }}
                secondaryTypographyProps={{ fontSize: 10 }}
              />
              <Chip size="small" label={subtreeCount(node)} sx={{ height: 18, fontSize: 10 }} />
              {onChange && (
                <Tooltip title="Apagar (com o que está dentro)">
                  <IconButton
                    size="small"
                    onClick={(event) => {
                      event.stopPropagation();
                      onChange(removeNode(nodes, node.id));
                    }}
                    sx={{ ml: 0.5, p: 0.25 }}
                  >
                    <DeleteOutlineIcon sx={{ fontSize: 16 }} />
                  </IconButton>
                </Tooltip>
              )}
            </ListItemButton>
          </Box>
          {renderTree(node.children, depth + 1)}
        </Box>
      );
    });

  return (
    <Box
      onDragOver={(event) => {
        if (!dragId) return;
        event.preventDefault();
        if (target?.id !== null) setTarget({ id: null, position: "after" });
      }}
      onDrop={(event) => drop(event, null, "after")}
      sx={{
        border: 1,
        borderColor: target?.id === null ? "primary.main" : "divider",
        borderRadius: 1,
        maxHeight: 420,
        minHeight: 80,
        overflowY: "auto",
        p: 0.5,
      }}
    >
      {nodes.length === 0 ? (
        <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>
          {editable ? "Sem layout ainda. Comece com uma nova seção ou um novo grupo." : "Sem layout."}
        </Typography>
      ) : (
        <List dense disablePadding>
          {renderTree(nodes, 0)}
        </List>
      )}
    </Box>
  );
}

interface NodeFormProps {
  gameId: string;
  node: LayoutNode;
  count: number;
  onChange: (patch: Partial<LayoutNode>) => void;
  onChangeMatch: (patch: Partial<LayoutMatch>) => void;
  /** Põe nós novos dentro deste (o que a macro cria). */
  onAddChildren: (nodes: LayoutNode[]) => void;
}

function NodeForm({ gameId, node, count, onChange, onChangeMatch, onAddChildren }: NodeFormProps) {
  const upload = useUploadMedia();
  const [macroMenu, setMacroMenu] = useState<HTMLElement | null>(null);
  const [macro, setMacro] = useState<LayoutMacro | null>(null);
  const [ruleMenu, setRuleMenu] = useState<HTMLElement | null>(null);
  const [picking, setPicking] = useState<"include" | "exclude" | null>(null);
  const match = node.match;
  const rules = match?.rules ?? [];

  const setRule = (index: number, rule: LayoutRule) => onChangeMatch({ rules: rules.map((each, i) => (i === index ? rule : each)) });

  return (
    <Stack spacing={2}>
      <Stack direction="row" spacing={2} alignItems="flex-start">
        <TextField
          label="Nome"
          size="small"
          value={node.label}
          onChange={(event) => onChange({ label: event.target.value })}
          inputProps={{ maxLength: 80 }}
          sx={{ flexGrow: 1 }}
        />
        <IconUploadField
          currentMediaId={node.iconMediaId ?? null}
          kind="category"
          file={null}
          gameId={gameId}
          onChange={async (file) => {
            const result = await upload.mutateAsync({ file });
            onChange({ iconMediaId: result.media.id });
          }}
          onPick={(image) => onChange({ iconMediaId: image.mediaId })}
          onRemove={node.iconMediaId ? () => onChange({ iconMediaId: null }) : undefined}
        />
      </Stack>
      <Stack direction="row" spacing={2} alignItems="center" flexWrap="wrap">
        <Chip size="small" variant="outlined" label={match ? "Grupo" : "Seção"} />
        <FormControlLabel
          control={
            <Checkbox
              size="small"
              checked={node.defaultVisible !== false}
              onChange={(event) => onChange({ defaultVisible: event.target.checked ? null : false })}
            />
          }
          label="Começa ligado"
        />
        {match && (
          <Typography variant="caption" color="text.secondary">
            {count} ocupante(s) direto neste grupo
          </Typography>
        )}
        <Box sx={{ flexGrow: 1 }} />
        <Tooltip title={`Cria grupos dentro de ${node.label}`}>
          <Button size="small" startIcon={<AutoFixHighIcon />} onClick={(event) => setMacroMenu(event.currentTarget)}>
            Macro
          </Button>
        </Tooltip>
        <Menu anchorEl={macroMenu} open={Boolean(macroMenu)} onClose={() => setMacroMenu(null)}>
          {LAYOUT_MACROS.map((each) => (
            <MenuItem
              key={each.id}
              onClick={() => {
                setMacro(each);
                setMacroMenu(null);
              }}
            >
              <ListItemText primary={each.label} secondary={each.description} />
            </MenuItem>
          ))}
        </Menu>
        {macro && (
          <macro.Dialog
            targetName={node.label}
            onClose={() => setMacro(null)}
            onApply={(created) => {
              onAddChildren(created);
              setMacro(null);
            }}
          />
        )}
      </Stack>

      {match && (
        <>
          <Box>
            <Stack direction="row" alignItems="center" justifyContent="space-between">
              <Typography variant="subtitle2">Regras (todas valem)</Typography>
              <Button size="small" startIcon={<AddIcon />} onClick={(event) => setRuleMenu(event.currentTarget)}>
                Regra
              </Button>
              <Menu anchorEl={ruleMenu} open={Boolean(ruleMenu)} onClose={() => setRuleMenu(null)}>
                {(Object.keys(RULE_LABELS) as LayoutRule["type"][]).map((type) => (
                  <MenuItem
                    key={type}
                    onClick={() => {
                      onChangeMatch({ rules: [...rules, emptyRule(type)] });
                      setRuleMenu(null);
                    }}
                  >
                    {RULE_LABELS[type]}
                  </MenuItem>
                ))}
              </Menu>
            </Stack>
            <Stack spacing={1} sx={{ mt: 1 }}>
              {rules.length === 0 && (
                <Typography variant="caption" color="text.secondary">
                  Sem regras, o grupo só tem o que for incluído à mão.
                </Typography>
              )}
              {rules.map((rule, index) => (
                <Stack key={index} direction="row" spacing={1} alignItems="center">
                  <Typography variant="body2" sx={{ width: 120, flexShrink: 0 }}>
                    {RULE_LABELS[rule.type]}
                  </Typography>
                  <Box sx={{ flexGrow: 1 }}>
                    <RuleFields gameId={gameId} rule={rule} onChange={(next) => setRule(index, next)} />
                  </Box>
                  <IconButton size="small" onClick={() => onChangeMatch({ rules: rules.filter((_, i) => i !== index) })}>
                    <CloseIcon fontSize="small" />
                  </IconButton>
                </Stack>
              ))}
            </Stack>
          </Box>

          {(["include", "exclude"] as const).map((which) => (
            <Box key={which}>
              <Stack direction="row" alignItems="center" justifyContent="space-between">
                <Typography variant="subtitle2">{which === "include" ? "Incluir à mão" : "Excluir à mão"}</Typography>
                <Button size="small" startIcon={<AddIcon />} onClick={() => setPicking(which)}>
                  Escolher
                </Button>
              </Stack>
              <Stack direction="row" flexWrap="wrap" gap={0.5} sx={{ mt: 0.5 }}>
                {match[which].map((ref) => (
                  <Chip
                    key={`${ref.kind}:${ref.extId}`}
                    size="small"
                    label={ref.extId}
                    onDelete={() => onChangeMatch({ [which]: match[which].filter((other) => other !== ref) })}
                  />
                ))}
              </Stack>
            </Box>
          ))}
          <ApiContentSelector
            open={picking !== null}
            gameId={gameId}
            title={picking === "exclude" ? "Excluir do grupo" : "Incluir no grupo"}
            onClose={() => setPicking(null)}
            onConfirm={(selection) => {
              const kind = (selection.resolvedKind ?? selection.kind) === "entity" ? "entity" : "item";
              const ref: LayoutRef = { kind, extId: selection.extId };
              if (picking && !match[picking].some((other) => other.kind === ref.kind && other.extId === ref.extId)) {
                onChangeMatch({ [picking]: [...match[picking], ref] });
              }
              setPicking(null);
            }}
          />
        </>
      )}
    </Stack>
  );
}

interface RuleFieldsProps {
  gameId: string;
  rule: LayoutRule;
  onChange: (rule: LayoutRule) => void;
}

function numberOrNull(value: string): number | null {
  if (value.trim() === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function RuleFields({ gameId, rule, onChange }: RuleFieldsProps) {
  const categories = useContentList<CategoryDocument>(gameId, "categories", { size: MAX_PAGE_SIZE, sort: "name" });
  const events = useContentList<EventDocument>(gameId, "events", { size: MAX_PAGE_SIZE, sort: "name" });
  const rarities = useRarities(gameId);
  const attributes = useAttributeDefinitions(gameId);

  const multi = (options: { id: string; label: string }[], values: string[], set: (values: string[]) => void, freeSolo = false) => (
    <Autocomplete
      multiple
      size="small"
      freeSolo={freeSolo}
      options={options.map((option) => option.id)}
      getOptionLabel={(id) => options.find((option) => option.id === id)?.label ?? id}
      value={values}
      onChange={(_, next) => set(next as string[])}
      renderInput={(params) => <TextField {...params} placeholder={values.length ? "" : "escolha…"} />}
    />
  );
  const range = (min: number | null | undefined, max: number | null | undefined, set: (min: number | null, max: number | null) => void) => (
    <Stack direction="row" spacing={1}>
      <TextField size="small" type="number" label="de" value={min ?? ""} onChange={(e) => set(numberOrNull(e.target.value), max ?? null)} />
      <TextField size="small" type="number" label="até" value={max ?? ""} onChange={(e) => set(min ?? null, numberOrNull(e.target.value))} />
    </Stack>
  );

  switch (rule.type) {
    case "category":
      return multi(
        (categories.data?.content ?? [])
          .filter((category) => category.appliesTo !== "location")
          .map((category) => ({ id: category.extId, label: category.name })),
        rule.values,
        (values) => onChange({ ...rule, values }),
      );
    case "event":
      return multi(
        (events.data?.content ?? []).map((event) => ({ id: event.extId, label: event.name })),
        rule.values,
        (values) => onChange({ ...rule, values }),
      );
    case "rarity":
      return multi(
        (rarities.data ?? []).map((rarity) => ({ id: rarity.code, label: rarity.name })),
        rule.values,
        (values) => onChange({ ...rule, values }),
      );
    case "kind":
      return multi(
        [
          { id: "item", label: "Item" },
          { id: "entity", label: "Entidade" },
        ],
        rule.values,
        (values) => onChange({ ...rule, values: values as ("item" | "entity")[] }),
      );
    case "level":
      return range(rule.min, rule.max, (min, max) => onChange({ ...rule, min, max }));
    case "attribute":
      return (
        <Stack spacing={1}>
          <Autocomplete
            size="small"
            freeSolo
            options={(attributes.data ?? []).map((definition) => definition.key)}
            getOptionLabel={(key) => attributes.data?.find((definition) => definition.key === key)?.label ?? key}
            value={rule.key || null}
            onChange={(_, key) => onChange({ ...rule, key: (key as string | null) ?? "" })}
            onInputChange={(_, key, reason) => reason === "input" && onChange({ ...rule, key })}
            renderInput={(params) => <TextField {...params} label="Atributo" />}
          />
          <Typography variant="caption" color="text.secondary">
            Valores (texto, Enter para cada) e/ou faixa numérica:
          </Typography>
          {multi([], rule.values ?? [], (values) => onChange({ ...rule, values }), true)}
          {range(rule.min, rule.max, (min, max) => onChange({ ...rule, min, max }))}
        </Stack>
      );
  }
}
