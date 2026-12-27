import { Navigate, Route, Routes, useParams } from "react-router-dom";
import { MapView } from "./components/map/MapView";
import { Home } from "./components/Home";
import { MainLayout } from "./layouts/MainLayout";
import { GameDashboard } from "./components/GameDashboard";
import { MapSelectorPage } from "./components/map/MapSelectorPage";
import { ItemsPage } from "./components/item/ItemsPage";
import { CategoryPanelPage } from "./components/common/CategoryPanelPage";
import { RecipesPage } from "./components/recipe/RecipesPage";
import { EntityPage } from "./components/entity/EntityPage";
import { EntityDetailsPage } from "./components/entity/EntityDetailsPage";
import { ShopsPage } from "./components/shop/ShopsPage";
import { EventsPage } from "./components/event/EventsPage";
import { EventDetailsPage } from "./components/event/EventDetailsPage";
import { CodesPage } from "./components/CodesPage";
import { GameToolRoute, GameToolsPage } from "./components/calculator/GameToolsPage";
import { SpawnSimulatorPage } from "./components/simulator/SpawnSimulatorPage";
import { GAME_TOOLS } from "./components/calculator/gameTools";
import { ItemBuilderPage } from "./components/item/ItemBuilderPage";
import { ItemDetailsPage } from "./components/item/ItemDetailsPage";
import { RecipeDetailsPage } from "./components/recipe/RecipeDetailsPage";
import { Typography } from "@mui/material";
import { ConjuntosPage } from "./components/item/ConjuntosPage";
import { ConjuntosDetain } from "./components/item/ConjuntosDetain";
import { CategoriesPage } from "./components/category/CategoriesPage";
import { CategoryDetailsPage } from "./components/category/CategoryDetailsPage";
import { RaritiesPage } from "./components/rarity/RaritiesPage";
import { AttributesPage } from "./components/attribute/AttributesPage";
import { GameSettingsPage } from "./components/game/GameSettingsPage";
import { MetadataDetailsPage } from "./components/item/MetadataDetailsPage";
import { LocationDetailsPage } from "./components/location/LocationDetailsPage";
import { LocationsPage } from "./components/location/LocationsPage";
import { LoginPage } from "./components/auth/LoginPage";
import { ToolsPage } from "./components/tools/ToolsPage";

/** Leva /calculator/... para o mesmo destino em /tools/..., preservando links salvos. */
function CalculatorRedirect() {
  const { gameId, "*": rest } = useParams();
  return <Navigate to={`/game/${gameId}/tools/${rest ?? ""}`} replace />;
}

export function RoutesPage() {
  return (
    <Routes>
      <Route element={<MainLayout />}>
        {/* Rota Inicial (Seleção de Jogo) */}
        <Route path="/" element={<Home />} />

        {/* Entrar, criar conta e trocar de conta */}
        <Route path="/login" element={<LoginPage />} />

        {/* Utilitários: restrito a platform_admin, verificado na própria página */}
        <Route path="/utilitarios" element={<ToolsPage />} />

        {/* Rotas de um jogo específico */}
        <Route path="/game/:gameId">
          <Route index element={<GameDashboard />} />
          <Route path="map">
            <Route index element={<MapSelectorPage />} />
            <Route path=":mapId" element={<MapView />} />
            <Route path=":mapId/:view" element={<MapView />} />
          </Route>

          {/* Placeholders adicionais baseados nos novos botões da Header */}
          <Route
            path="items"
            element={
              <CategoryPanelPage
                resource="items"
                filterKey="category"
                kind="item"
                optionKind="category"
                listPath="items/list"
                title={(gameId) => `Itens de ${gameId}`}
                label="Escolha uma categoria para explorar os itens."
                allLabel="Todos os itens"
                optionsLabel="Categorias"
                resultsLabel="Itens"
                searchPlaceholder="Pesquisar itens e categorias..."
                emptyResultsMessage="Nenhum item encontrado."
                emptyMessage="Nenhuma categoria encontrada."
                unit={["item", "itens"]}
              />
            }
          />
          <Route path="items/list/:category?" element={<ItemsPage />} />
          <Route path="items/view/:itemId" element={<ItemDetailsPage />} />
          <Route path="items/build/:itemId?" element={<ItemBuilderPage />} />
          <Route
            path="recipes"
            element={
              <CategoryPanelPage
                resource="recipes"
                filterKey="station"
                kind="recipe"
                optionKind="recipe"
                listPath="recipes/list"
                title={(gameId) => `Receitas de ${gameId}`}
                label="Escolha uma bancada para explorar as receitas."
                allLabel="Todas as receitas"
                optionsLabel="Bancadas"
                resultsLabel="Receitas"
                searchPlaceholder="Pesquisar receitas e bancadas..."
                emptyResultsMessage="Nenhuma receita encontrada."
                emptyMessage="Nenhuma bancada encontrada."
                unit={["receita", "receitas"]}
              />
            }
          />
          <Route path="recipes/list/:category?" element={<RecipesPage />} />
          <Route path="recipes/view/:recipeId" element={<RecipeDetailsPage />} />
          <Route path="conjuntos" element={<ConjuntosPage />} />
          <Route path="conjuntos/:conjuntoId" element={<ConjuntosDetain />} />
          <Route
            path="entity"
            element={
              <CategoryPanelPage
                resource="entities"
                filterKey="category"
                kind="entity"
                optionKind="category"
                listPath="entity/list"
                title={(gameId) => `Entidades de ${gameId}`}
                label="Escolha uma categoria para explorar as entidades."
                allLabel="Todas as entidades"
                optionsLabel="Categorias"
                resultsLabel="Entidades"
                searchPlaceholder="Pesquisar entidades e categorias..."
                emptyResultsMessage="Nenhuma entidade encontrada."
                emptyMessage="Nenhuma categoria encontrada."
                unit={["entidade", "entidades"]}
              />
            }
          />
          <Route path="entity/list/:category?" element={<EntityPage />} />
          <Route path="entity/view/:entityId" element={<EntityDetailsPage />} />
          <Route path="locations/list/:type?" element={<LocationsPage />} />
          <Route path="locations/view/:locationId" element={<LocationDetailsPage />} />
          <Route path="shops/list/:category?" element={<ShopsPage />} />
          <Route path="events" element={<EventsPage />} />
          <Route path="events/view/:eventId" element={<EventDetailsPage />} />
          <Route path="categories" element={<CategoriesPage />} />
          <Route path="categories/view/:categoryId/:tab?" element={<CategoryDetailsPage />} />
          <Route path="rarities" element={<RaritiesPage />} />
          <Route path="attributes" element={<AttributesPage />} />
          <Route path="settings" element={<GameSettingsPage />} />
          <Route path="metadado/view/:type" element={<MetadataDetailsPage />} />
          <Route path="codes" element={<CodesPage />} />
          <Route path="tools">
            <Route index element={<GameToolsPage />} />
            {GAME_TOOLS.map((tool) => (
              <Route key={tool.id} path={tool.id} element={<GameToolRoute tool={tool} />} />
            ))}
          </Route>
          {/* Endereço antigo da seção, de antes de virar Ferramentas */}
          <Route path="calculator/*" element={<CalculatorRedirect />} />
          <Route path="simulador" element={<SpawnSimulatorPage />} />
          <Route path="quests" element={<Typography p={4} variant="h4">Lista de Missões (Em Breve)</Typography>} />
        </Route>

        {/* Redirecionar rotas inexistentes para a home */}
        <Route path="*" element={<Navigate to="/" />} />
      </Route>
    </Routes>
  );
}
