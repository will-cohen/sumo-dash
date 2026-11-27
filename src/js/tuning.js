// Live-tunable gameplay parameters (Phase 2 feel tuning)

const SCHEMA = {
  Dash: {
    minDashSpeed: [100, 0, 1500, 10],
    maxDashSpeed: [500, 0, 2500, 10],
    maxCharge: [60, 1, 180, 1], // frames to full power
    maxPull: [40, 0, 150, 1], // cue pull-back at full charge (px)
    cooldown: [80, 0, 120, 1], // frames
    cueFade: [20, 1, 60, 1], // frames to fade cue in/out
  },
  Physics: {
    damping: [1.5, 0, 10, 0.1], // floor drag
    restitution: [0.6, 0, 1.5, 0.05],
    friction: [2, 0, 10, 0.05],
    playerMass: [1, 0.1, 10, 0.1],
    opponentMass: [1, 0.1, 10, 0.1],
    arenaRadius: [250, 100, 290, 5],
  },
};

export const params = Object.fromEntries(
  Object.values(SCHEMA).flatMap((g) => Object.entries(g).map(([k, [v]]) => [k, v])),
);

export function mountTuningPanel(el, onChange) {
  el.innerHTML = Object.entries(SCHEMA)
    .map(
      ([group, fields]) =>
        `<h3 class="font-bold mt-2">${group}</h3>` +
        Object.entries(fields)
          .map(
            ([k, [v, min, max, step]]) => `<label class="block">
              <span class="flex justify-between"><span>${k}</span><output>${v}</output></span>
              <input type="range" class="range range-xs range-info" name="${k}" min="${min}" max="${max}" step="${step}" value="${v}">
            </label>`,
          )
          .join(""),
    )
    .join("");

  el.addEventListener("input", (e) => {
    const { name, value } = e.target;
    params[name] = Number(value);
    e.target.previousElementSibling.lastElementChild.value = value;
    onChange(name);
  });
}
