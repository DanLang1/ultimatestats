import { router, Stack } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { ThemedView } from '@/components/ThemedView';
import { useAlert } from '@/components/ui/AlertProvider';
import { ShareConfirmModal } from '@/components/ui/ShareConfirmModal';
import { TournamentPickerModal } from '@/components/ui/TournamentPickerModal';
import LiveGameRow from '@/components/view-stats/LiveGameRow';
import SavedGamesEmptyState from '@/components/view-stats/SavedGamesEmptyState';
import SavedGamesHeader from '@/components/view-stats/SavedGamesHeader';
import SavedGamesList from '@/components/view-stats/SavedGamesList';
import SavedGamesSelectBar from '@/components/view-stats/SavedGamesSelectBar';
import { SavedGamesTeamSheet } from '@/components/view-stats/SavedGamesTeamSheet';
import { useTheme } from '@/context/ThemeContext';
import { useCompletedAdvancedGameSummaries } from '@/hooks/advancedTracking/useAdvancedGameQueries';
import { useSavedBasicGames } from '@/hooks/basic/useSavedBasicGames';
import { useHasLiveStats } from '@/hooks/useActiveGameSession';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import { advancedGameHasNotes } from '@/lib/advancedTracking/gameNoteUtils';
import type { AdvancedTrackedGame } from '@/lib/advancedTracking/types';
import {
  advancedGameSummaryToTeamListItem,
  basicGameToListItem,
  GameListItem,
  isScrimmage,
} from '@/lib/gameListUtils';
import {
  countTeamSearchMatches,
  getSelectionKind,
  SavedGamesSortKey,
  summarizeSavedGameTeams,
} from '@/lib/savedGamesListUtils';
import { reportError } from '@/lib/sentry';
import { serializeAdvancedGames, serializeGames, uploadPayload } from '@/lib/sharing';
import { type ShareAction, SHARE_DATA_UPLOAD_ERROR_MESSAGE } from '@/lib/sharing/shareActionUtils';
import { attachTournaments, buildTournamentIndex } from '@/lib/tournamentIndex';
import { useTrackedSavedAdvancedGamesStore } from '@/store/advancedTracking/savedGamesStore';
import { useTrackedAdvancedTrackingStore } from '@/store/advancedTracking/trackingStore';
import { useTrackedGameStore } from '@/store/basic/gameStore';
import { useTrackedSavedBasicGamesStore } from '@/store/basic/savedGamesStore';
import { useTrackedTeamStore } from '@/store/teamStore';
import { useTrackedTournamentStore } from '@/store/tournamentStore';

const GAME_NAVIGATION_GUARD_MS = 750;

/** The share awaiting confirmation, with whether its games have notes to offer sharing. */
interface PendingShare {
  action: ShareAction;
  canIncludeNotes: boolean;
}

export default function StatsScreen() {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);
  const hasLiveStats = useHasLiveStats();
  const { deleteSavedGames } = useTrackedGameStore();
  const { teams } = useTrackedTeamStore();
  const savedGames = useSavedBasicGames();
  const { savedGamesLoadStatus: basicGamesLoadStatus } = useTrackedSavedBasicGamesStore();
  const { data: completedAdvancedSavedGameSummaries, isLoading: advancedSummariesLoading } =
    useCompletedAdvancedGameSummaries();
  const isLoadingSavedGames = basicGamesLoadStatus === 'loading' || advancedSummariesLoading;
  const didBasicGamesFailToLoad = basicGamesLoadStatus === 'failed';
  const { deleteSavedGame: deleteAdvancedSavedGame } = useTrackedAdvancedTrackingStore();
  const { loadGame: loadAdvancedGame, loadGames: loadAdvancedGames } =
    useTrackedSavedAdvancedGamesStore();
  const { showAlert } = useAlert();
  const { tournaments, gameLinks, addGamesToTournament, removeGameFromTournament } =
    useTrackedTournamentStore();
  // Null shows the team with the newest game.
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);
  const [showTeamSheet, setShowTeamSheet] = useState(false);
  // Lives here so the sort survives the list remounting on a team switch.
  const [sortKey, setSortKey] = useState<SavedGamesSortKey>('newest');
  // Lives here so a search can carry over to another team that has matches.
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSavedGameIds, setSelectedSavedGameIds] = useState<Set<string>>(new Set());
  const [selectionMode, setSelectionMode] = useState(false);
  const [showTournamentPicker, setShowTournamentPicker] = useState(false);
  const [pendingShare, setPendingShare] = useState<PendingShare | null>(null);
  const isNavigatingToGameRef = useRef(false);

  const allGames = attachTournaments(
    [
      ...savedGames.map((g) => basicGameToListItem(g, teams)),
      ...completedAdvancedSavedGameSummaries.map((summary) =>
        advancedGameSummaryToTeamListItem(summary, teams),
      ),
    ],
    buildTournamentIndex(tournaments, gameLinks),
  ).sort((a, b) => b.timestamp - a.timestamp);
  const savedGameTeams = summarizeSavedGameTeams(allGames);
  // Falls back to the newest team when the selected team has no games left.
  const currentTeam =
    savedGameTeams.find((team) => team.id === selectedTeamId) ?? savedGameTeams[0] ?? null;
  const hasMultipleTeams = savedGameTeams.length > 1;
  const otherTeams = savedGameTeams.filter((team) => team.id !== currentTeam?.id);
  const isSearching = searchQuery.trim() !== '';
  const otherTeamSearchMatches = isSearching
    ? countTeamSearchMatches(otherTeams, allGames, searchQuery)
    : [];
  const teamGames = allGames.filter((game) => game.teamId === currentTeam?.id);
  const selectedGames = teamGames.filter((game) => selectedSavedGameIds.has(game.id));

  const releaseNavigationGuard = () => {
    setTimeout(() => {
      isNavigatingToGameRef.current = false;
    }, GAME_NAVIGATION_GUARD_MS);
  };

  const handleSelectGame = async (game: GameListItem) => {
    if (isNavigatingToGameRef.current) return;

    isNavigatingToGameRef.current = true;

    try {
      if (game.kind === 'advanced') {
        await loadAdvancedGame(game.id);

        router.push({
          pathname: '/advanced-tracking/analytics/[gameId]',
          params: { gameId: game.id },
        });
        return;
      }

      router.push({ pathname: '/saved-games/[gameId]', params: { gameId: game.id } });
    } finally {
      releaseNavigationGuard();
    }
  };

  const handleToggleSavedGameSelection = (gameId: string) => {
    setSelectedSavedGameIds((prev) => {
      const next = new Set(prev);
      if (next.has(gameId)) next.delete(gameId);
      else next.add(gameId);
      return next;
    });
  };

  const handleSelectTeam = (teamId: string) => {
    setSelectedTeamId(teamId);
    setSelectedSavedGameIds(new Set());
    setSearchQuery('');
  };

  // Keeps the search so the team's matches show.
  const handleSearchTeam = (teamId: string) => {
    setSelectedTeamId(teamId);
    setSelectedSavedGameIds(new Set());
  };

  const handleToggleSelectionMode = () => {
    setSelectionMode((prev) => !prev);
    setSelectedSavedGameIds(new Set());
  };

  const handleEnterSelectionWithGame = (gameId: string) => {
    setSelectionMode(true);
    setSelectedSavedGameIds(new Set([gameId]));
  };

  const handleExitSelectionMode = () => {
    setSelectionMode(false);
    setSelectedSavedGameIds(new Set());
  };

  const handleBulkDeleteGames = async () => {
    const count = selectedGames.length;
    if (count === 0) return;
    // The list then falls back to another team, where this team's search would be stale.
    const emptiesShownTeam = count === teamGames.length;

    showAlert({
      title: 'Delete Games?',
      message: `Are you sure you want to delete ${count} selected game${count !== 1 ? 's' : ''}?`,
      buttons: [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              const basicIds = selectedGames
                .filter((game) => game.kind === 'basic')
                .map((game) => game.id);
              const advancedIds = selectedGames
                .filter((game) => game.kind === 'advanced')
                .map((game) => game.id);

              if (basicIds.length > 0) {
                await Promise.all(
                  basicIds.map((gameId) => removeGameFromTournament('basic', gameId)),
                );
                await deleteSavedGames(basicIds);
              }
              // Advanced game deletion is synchronous in the advanced tracking store.
              for (const gameId of advancedIds) {
                await removeGameFromTournament('advanced', gameId);
                await deleteAdvancedSavedGame(gameId);
              }
              if (emptiesShownTeam) {
                setSearchQuery('');
              }
            } catch (error) {
              reportError('saved-games-bulk-delete', error);
              showAlert({
                title: 'Delete failed',
                message: 'Some games could not be deleted. Please try again.',
              });
            } finally {
              setSelectedSavedGameIds(new Set());
            }
          },
        },
      ],
    });
  };

  const handleBulkShareGames = async () => {
    const isAdvancedSelection = getSelectionKind(selectedGames) === 'advanced';
    const gameIds = new Set(selectedGames.map((game) => game.id));
    if (isAdvancedSelection) {
      // Loaded before confirming so the confirmation knows whether to offer sharing notes.
      let games: AdvancedTrackedGame[];
      try {
        games = await loadAdvancedGames([...gameIds]);
      } catch (error) {
        reportError('saved-games-bulk-share-load', error);
        showAlert({
          title: 'Share failed',
          message: 'Could not load the selected games. Please try again.',
        });
        return;
      }
      setPendingShare({
        canIncludeNotes: games.some(advancedGameHasNotes),
        action: async ({ includeNotes }) => {
          const payload = serializeAdvancedGames(games, { includeNotes });
          const { url } = await uploadPayload(payload);
          return url;
        },
      });
      return;
    }

    setPendingShare({
      canIncludeNotes: false,
      action: async () => {
        const games = savedGames.filter((game) => gameIds.has(game.id));
        const payload = serializeGames(games);
        const { url } = await uploadPayload(payload);
        return url;
      },
    });
  };

  // The selection stays for Back.
  const handleViewStats = () => {
    // One game has nothing to combine, so it opens like a row tap.
    if (selectedGames.length === 1) {
      void handleSelectGame(selectedGames[0]);
      return;
    }

    // Scrimmages have no result to combine, so View stats skips them; a combine's header notes
    // how many, and the select bar already showed them when one game is left.
    const combinedGames = selectedGames.filter((game) => !isScrimmage(game));
    if (combinedGames.length === 1) {
      void handleSelectGame(combinedGames[0]);
      return;
    }

    router.push({
      pathname: '/combined-stats',
      params: {
        kind: getSelectionKind(combinedGames),
        gameIds: combinedGames.map((game) => game.id).join(','),
        excludedScrimmageCount: String(selectedGames.length - combinedGames.length),
      },
    });
  };

  const handleTournamentSelected = async (tournamentId: string) => {
    try {
      const didAdd = await addGamesToTournament(
        tournamentId,
        getSelectionKind(selectedGames),
        selectedGames.map((game) => game.id),
      );
      if (!didAdd) {
        showAlert({
          title: 'Tournament unavailable',
          message: 'Could not add the selected games to this tournament.',
        });
        return;
      }
      handleExitSelectionMode();
    } catch (error) {
      reportError('tournament-add-games', error);
      showAlert({
        title: 'Save failed',
        message: 'Could not assign all games to the tournament. Please try again.',
      });
    }
  };

  const handleCancelShare = () => {
    setPendingShare(null);
  };

  const handleCloseShareReady = () => {
    setPendingShare(null);
    handleExitSelectionMode();
  };

  return (
    <ThemedView
      testID="saved-games-screen"
      style={[styles.container, { backgroundColor: palette.background }]}>
      <Stack.Screen options={{ headerShown: false }} />

      <SavedGamesHeader
        title={currentTeam?.name ?? 'SAVED GAMES'}
        onSwitchTeam={hasMultipleTeams ? () => setShowTeamSheet(true) : null}
        selectionMode={selectionMode}
        onToggleSelectionMode={handleToggleSelectionMode}
        // Saved Games is the Stats tab's root, so Back leaves the tab. `router.back()` would rely
        // on tab history, which is empty when Game Complete replaces straight into this tab.
        onBack={() => router.navigate('/dashboard')}
      />

      {isLoadingSavedGames ? (
        <View testID="saved-games-loading" style={styles.loading}>
          <ActivityIndicator color={palette.accent} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scrollContent}>
          {didBasicGamesFailToLoad ? (
            <View
              testID="saved-games-load-error"
              style={[styles.loadError, { backgroundColor: palette.dangerTint }]}>
              <ThemedText style={[styles.loadErrorText, { color: palette.danger }]}>
                Could not load your basic saved games. Restart the app to try again.
              </ThemedText>
            </View>
          ) : null}
          {hasLiveStats ? <LiveGameRow /> : null}
          {currentTeam === null ? (
            <SavedGamesEmptyState />
          ) : (
            <SavedGamesList
              // Remounting resets the tournament and game type filters when the team changes.
              key={currentTeam.id}
              games={teamGames}
              teamName={currentTeam.name}
              sortKey={sortKey}
              onChangeSortKey={setSortKey}
              onSelectGame={handleSelectGame}
              selectedGameIds={selectedSavedGameIds}
              onToggleGameSelection={handleToggleSavedGameSelection}
              onEnterSelectionWithGame={handleEnterSelectionWithGame}
              onClearSelection={() => setSelectedSavedGameIds(new Set())}
              onSelectGames={(gameIds) => setSelectedSavedGameIds(new Set(gameIds))}
              selectionMode={selectionMode}
              searchQuery={searchQuery}
              onChangeSearchQuery={setSearchQuery}
              otherTeams={otherTeams}
              onSelectTeam={handleSelectTeam}
              onShowAllTeams={() => setShowTeamSheet(true)}
              otherTeamSearchMatches={otherTeamSearchMatches}
              onSearchTeam={handleSearchTeam}
            />
          )}
        </ScrollView>
      )}

      <SavedGamesSelectBar
        selectedGames={selectedGames}
        onViewStats={handleViewStats}
        onAddToTournament={() => setShowTournamentPicker(true)}
        onShare={handleBulkShareGames}
        onDelete={handleBulkDeleteGames}
      />

      {selectedGames.length > 0 && (
        <TournamentPickerModal
          visible={showTournamentPicker}
          gameKind={selectedGames[0].kind}
          gameIds={selectedGames.map((game) => game.id)}
          onSelect={handleTournamentSelected}
          onClose={() => setShowTournamentPicker(false)}
        />
      )}

      {currentTeam && (
        <SavedGamesTeamSheet
          visible={showTeamSheet}
          teams={savedGameTeams}
          selectedTeamId={currentTeam.id}
          onSelectTeam={handleSelectTeam}
          onClose={() => setShowTeamSheet(false)}
        />
      )}

      {pendingShare !== null && (
        <ShareConfirmModal
          visible
          onConfirm={pendingShare.action}
          canIncludeNotes={pendingShare.canIncludeNotes}
          errorMessage={SHARE_DATA_UPLOAD_ERROR_MESSAGE}
          onCancel={handleCancelShare}
          onCloseReady={handleCloseShareReady}
        />
      )}
    </ThemedView>
  );
}

function createStyles(sizeClass: SizeClass) {
  return StyleSheet.create({
    container: {
      flex: 1,
    },
    loading: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    loadError: {
      borderRadius: 12,
      padding: 12,
    },
    loadErrorText: {
      fontSize: scaleBySizeClass(14, sizeClass),
    },
    scrollContent: {
      padding: 16,
      paddingTop: 8,
      gap: scaleBySizeClass(16, sizeClass),
    },
  });
}
