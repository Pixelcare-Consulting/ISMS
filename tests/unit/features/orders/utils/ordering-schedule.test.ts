import { dropsPerMonthForFrequency } from "@/features/demand-planning/engine/demand-planning.constants";
import {
  dropsPerMonthForOrderingSchedule,
  orderingScheduleCadenceOptions,
  orderingScheduleTags,
  selectBranchesForOrderingSchedule,
} from "@/features/orders/utils/ordering-schedule";

const monday = 1;
const thursday = 4;

describe("orderingScheduleTags", () => {
  it("joins F4 and Monday with an en dash", () => {
    expect(
      orderingScheduleTags({ frequencyCode: "F4", deliveryDays: [monday] }),
    ).toEqual(["F4\u2013Monday"]);
  });

  it("returns one tag per delivery day", () => {
    expect(
      orderingScheduleTags({
        frequencyCode: "F4",
        deliveryDays: [thursday, monday],
      }),
    ).toEqual(["F4\u2013Monday", "F4\u2013Thursday"]);
  });

  it("returns none when the branch has no schedule", () => {
    expect(orderingScheduleTags(null)).toEqual([]);
    expect(orderingScheduleTags(undefined)).toEqual([]);
  });
});

describe("selectBranchesForOrderingSchedule", () => {
  const branches = [
    {
      id: "mon",
      dealerId: "dealer-a",
      frequencyCode: "F4",
      deliveryDays: [monday],
    },
    {
      id: "both",
      dealerId: "dealer-a",
      frequencyCode: "F4",
      deliveryDays: [monday, thursday],
    },
    {
      id: "thu-other",
      dealerId: "dealer-b",
      frequencyCode: "F4",
      deliveryDays: [thursday],
    },
    {
      id: "unscheduled",
      dealerId: "dealer-a",
      frequencyCode: null,
      deliveryDays: [] as number[],
    },
  ];

  it("limits selected dealers to branches that carry the schedule tag", () => {
    expect(
      selectBranchesForOrderingSchedule(branches, {
        dealerIds: ["dealer-a"],
        scheduleTag: "F4\u2013Monday",
      }).map((branch) => branch.id),
    ).toEqual(["mon", "both"]);
  });

  it("restores every branch of the selected dealers when the tag is cleared", () => {
    expect(
      selectBranchesForOrderingSchedule(branches, {
        dealerIds: ["dealer-a"],
        scheduleTag: "",
      }).map((branch) => branch.id),
    ).toEqual(["mon", "both", "unscheduled"]);
  });

  it("keeps all branches when Suggested orders leaves the schedule blank", () => {
    expect(
      selectBranchesForOrderingSchedule(branches, {
        dealerIds: null,
        scheduleTag: "  ",
      }).map((branch) => branch.id),
    ).toEqual(["mon", "both", "thu-other", "unscheduled"]);
  });

  it("starts a draft only for a branch on the selected schedule", () => {
    expect(
      selectBranchesForOrderingSchedule(branches, {
        dealerIds: null,
        scheduleTag: "F4\u2013Thursday",
      }).map((branch) => branch.id),
    ).toEqual(["both", "thu-other"]);
  });
});

describe("dropsPerMonthForOrderingSchedule", () => {
  const tuesday = 2;
  const monday = 1;

  const twiceWeekly = [
    {
      frequencyCode: "F4",
      frequency: "twice_weekly",
      deliveryDays: [tuesday],
    },
    {
      frequencyCode: "F4",
      frequency: "twice_weekly",
      deliveryDays: [tuesday, 5],
    },
  ];

  it("carries the frequency code cadence on the schedule option", () => {
    expect(orderingScheduleCadenceOptions(twiceWeekly)).toEqual([
      {
        tag: "F4\u2013Friday",
        frequencyCode: "F4",
        frequency: "twice_weekly",
      },
      {
        tag: "F4\u2013Tuesday",
        frequencyCode: "F4",
        frequency: "twice_weekly",
      },
    ]);
  });

  it("uses that frequency code's drops per month", () => {
    expect(dropsPerMonthForOrderingSchedule(twiceWeekly, "F4\u2013Tuesday")).toBe(
      dropsPerMonthForFrequency("twice_weekly"),
    );
  });

  it("uses the other code's cadence when the schedule changes", () => {
    const branches = [
      ...twiceWeekly,
      {
        frequencyCode: "M1",
        frequency: "monthly",
        deliveryDays: [monday],
      },
    ];
    expect(dropsPerMonthForOrderingSchedule(branches, "M1\u2013Monday")).toBe(
      dropsPerMonthForFrequency("monthly"),
    );
  });

  it("clears the override for all schedules", () => {
    expect(dropsPerMonthForOrderingSchedule(twiceWeekly, "")).toBeNull();
    expect(dropsPerMonthForOrderingSchedule(twiceWeekly, "  ")).toBeNull();
  });

  it("does not guess a cadence when branches on the tag disagree", () => {
    expect(
      dropsPerMonthForOrderingSchedule(
        [
          {
            frequencyCode: "F4",
            frequency: "twice_weekly",
            deliveryDays: [tuesday],
          },
          {
            frequencyCode: "F4",
            frequency: "weekly",
            deliveryDays: [tuesday],
          },
        ],
        "F4\u2013Tuesday",
      ),
    ).toBeNull();
  });

  it("does not infer cadence from delivery days when the frequency code has none", () => {
    expect(
      dropsPerMonthForOrderingSchedule(
        [
          {
            frequencyCode: "F4",
            frequency: null,
            deliveryDays: [tuesday, 5],
          },
        ],
        "F4\u2013Tuesday",
      ),
    ).toBeNull();
  });
});
