/** The metal body of the Deck theme: plate, speaker holes, paper slot. */
export function DeckBody() {
  return (
    <div className="deck-body" aria-hidden="true">
      <div className="deck-plate" />
      <div className="deck-lcd" />
      <div className="deck-grille" />
      <div className="deck-slot" />
    </div>
  );
}
