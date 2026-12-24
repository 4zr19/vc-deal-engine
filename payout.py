"""Payout calculator: when a company is sold, who gets what?

All money amounts are in dollars.
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class Deal:
    """The terms of one deal. The defaults are the base deal."""

    investment: float = 2_000_000
    pre_money: float = 8_000_000
    preference_multiple: float = 1.0  # 1.0 means "1x the investment"
    participating: bool = False
    cap_multiple: float | None = None  # 3.0 means total payout capped at 3x; None means no cap

    def __post_init__(self):
        """Reject deal terms that make no sense."""
        if self.investment <= 0 or self.pre_money <= 0:
            raise ValueError("Investment and pre-money must be greater than zero.")
        if self.preference_multiple < 0:
            raise ValueError("The preference cannot be negative.")
        if self.cap_multiple is not None:
            if not self.participating:
                raise ValueError("Only a participating deal can have a cap.")
            if self.cap_multiple < self.preference_multiple:
                raise ValueError("The cap cannot be lower than the preference.")

    @property
    def post_money(self):
        return self.pre_money + self.investment

    @property
    def ownership_share(self):
        return self.investment / self.post_money

    @property
    def preference(self):
        """The preference in dollars."""
        return self.preference_multiple * self.investment


def investor_payout(deal, exit_value):
    """Return how many dollars the investor receives."""
    if exit_value < 0:
        raise ValueError("The exit value cannot be negative.")

    plain_ownership = deal.ownership_share * exit_value

    if deal.participating:
        # Take the preference first, then a share of whatever is left.
        payout = deal.preference + deal.ownership_share * max(0, exit_value - deal.preference)
        if deal.cap_multiple is not None:
            cap = deal.cap_multiple * deal.investment
            # Limit the payout to the cap, unless plain ownership pays more.
            payout = max(min(payout, cap), plain_ownership)
    else:
        # Take whichever is larger: the preference or plain ownership.
        payout = max(deal.preference, plain_ownership)

    # The investor can never receive more than the company sold for.
    return min(payout, exit_value)


def founder_payout(deal, exit_value):
    """Return how many dollars the founders receive: everything left over."""
    return exit_value - investor_payout(deal, exit_value)


if __name__ == "__main__":
    # Change the terms here to try a different deal, for example:
    # deal = Deal(preference_multiple=2.0)
    # deal = Deal(participating=True, cap_multiple=3.0)
    deal = Deal()

    print(deal)
    print(f"Investor ownership: {deal.ownership_share:.1%}")
    print(f"{'Exit value':>15} {'Investor':>15} {'Founders':>15}")
    for exit_value in (1_000_000, 5_000_000, 10_000_000, 50_000_000):
        investor = investor_payout(deal, exit_value)
        founders = founder_payout(deal, exit_value)
        print(f"{exit_value:>15,.0f} {investor:>15,.0f} {founders:>15,.0f}")
