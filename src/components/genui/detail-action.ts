/**
 * The "View details" action shared by WorldMap and RankingChart. It goes through useTriggerAction as a
 * continue_conversation: the chat shows the human-friendly message, and the model also receives the
 * machine-friendly context (country + the exact filters of the card), so it can call
 * research_country_detail without guessing. See react-lang useTriggerAction and react-ui buildActionUserMessage.
 */
export type DetailQuery = {
  country: string;
  search_terms: string;
  from_year: number;
  to_year: number;
  open_access_only: boolean;
};

export function detailActionPlan(q: DetailQuery) {
  return {
    params: {
      context: {
        action: "show_country_detail",
        tool: "research_country_detail",
        country: q.country,
        search_terms: q.search_terms,
        from_year: q.from_year,
        to_year: q.to_year,
        open_access_only: q.open_access_only,
      },
    },
  };
}
