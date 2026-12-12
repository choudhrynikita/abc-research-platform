"use client";

export default function CoverageDrawer({ items = [] }) {
  const missing = items.filter((item) => item && item.missing);
  if (!missing.length) return null;
  return (
    <details className="coverage-drawer">
      <summary>Data coverage · {missing.length} not in this feed</summary>
      <ul>
        {missing.map((item) => (
          <li key={item.label}>
            <span>{item.label}</span>
            <span>Unavailable</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
