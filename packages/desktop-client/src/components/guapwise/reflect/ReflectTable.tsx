import type { ReactNode } from 'react';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { css } from '@emotion/css';

import { ChevronDownIcon } from '#components/guapwise/PlanTable';
import { gw } from '#components/guapwise/tokens';

export type TableLine = {
  key: string;
  /**
   * section: a big coloured heading ("Income"), group: a category group
   * heading, row: an indented line under a group, flat: a line in a table
   * without groups, total: a sum line, grand: the final line.
   */
  kind: 'section' | 'group' | 'row' | 'flat' | 'total' | 'grand';
  label: ReactNode;
  cells?: ReactNode[];
  color?: string;
  isOpen?: boolean;
  onToggle?: () => void;
};

const tableClass = css({
  width: '100%',
  borderCollapse: 'collapse',
  fontSize: 14,
  color: gw.text,
  '& th': {
    padding: '10px 14px',
    fontSize: 12,
    fontWeight: 600,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: gw.muted,
    textAlign: 'right',
    borderBottom: `1px solid ${gw.line}`,
    whiteSpace: 'nowrap',
  },
  '& th:first-of-type': { textAlign: 'left' },
  '& td': {
    padding: '9px 14px',
    textAlign: 'right',
    whiteSpace: 'nowrap',
    fontVariantNumeric: 'tabular-nums',
    borderBottom: `1px solid ${gw.line}`,
  },
  '& td:first-of-type': {
    textAlign: 'left',
    maxWidth: 360,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  // The card's own border closes the table, so the last row needs none.
  '& tbody tr:last-of-type td': { borderBottom: 0 },
  '& tr.row:hover td': { background: gw.rowHover },
  '& tr.group td, & tr.total td': {
    fontWeight: 600,
    background: gw.surfaceRaised,
  },
  '& tr.grand td': { fontWeight: 700, fontSize: 15 },
  '& tr.section td': {
    paddingTop: 20,
    fontSize: 17,
    fontWeight: 700,
    borderBottom: 0,
  },
});

/**
 * What a phone shows of a table, by column (0 is the first after the
 * name): one amount on the right, one under it, and the rest in small under
 * the name.
 */
export type PhoneColumns = { main: number; under?: number; notes?: number[] };

/** A money table: months across, rows grouped in sections. */
export function ReflectTable({
  headers,
  lines,
  phone,
}: {
  headers: ReactNode[];
  lines: TableLine[];
  phone: PhoneColumns;
}) {
  const { isNarrowWidth } = useResponsive();
  if (isNarrowWidth) {
    return <PhoneTable headers={headers} lines={lines} phone={phone} />;
  }
  return (
    <div style={{ overflowX: 'auto' }}>
      <table className={tableClass}>
        <thead>
          <tr>
            {headers.map((header, index) => (
              <th key={index} scope="col">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lines.map(line => (
            <tr
              key={line.key}
              className={line.kind === 'flat' ? 'row' : line.kind}
            >
              <td
                style={{
                  color: line.color,
                  paddingLeft:
                    line.kind === 'row' || line.kind === 'total' ? 30 : 14,
                }}
                colSpan={line.cells ? 1 : headers.length}
              >
                <LineLabel line={line} />
              </td>
              {line.cells?.map((cell, index) => (
                <td key={index}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function LineLabel({ line }: { line: TableLine }) {
  if (!line.onToggle) return line.label;
  return (
    <button
      type="button"
      aria-expanded={line.isOpen}
      onClick={line.onToggle}
      className={css({
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        padding: 0,
        border: 0,
        background: 'transparent',
        color: 'inherit',
        font: 'inherit',
        cursor: 'pointer',
      })}
    >
      <span
        style={{
          display: 'grid',
          transform: line.isOpen ? undefined : 'rotate(-90deg)',
          transition: 'transform 120ms',
        }}
      >
        <ChevronDownIcon />
      </span>
      {line.label}
    </button>
  );
}

/** The same lines as a list that needs no sideways scrolling. */
function PhoneTable({
  headers,
  lines,
  phone,
}: {
  headers: ReactNode[];
  lines: TableLine[];
  phone: PhoneColumns;
}) {
  return (
    <div style={{ padding: '4px 10px' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          gap: 12,
          padding: '8px 0 4px',
          fontSize: 13,
          fontWeight: 600,
          color: gw.muted,
        }}
      >
        <span>{headers[0]}</span>
        <span>{headers[phone.main + 1]}</span>
      </div>
      {lines.map((line, index) => {
        const isStrong = line.kind !== 'row' && line.kind !== 'flat';
        const under =
          phone.under != null ? line.cells?.[phone.under] : undefined;
        return (
          <div
            key={line.key}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              minHeight: 46,
              padding: '7px 0',
              paddingLeft: line.kind === 'row' ? 20 : 0,
              borderTop: index === 0 ? 0 : `1px solid ${gw.line}`,
              fontSize: line.kind === 'section' ? 16 : 15,
              fontWeight: isStrong ? 700 : 500,
              color: line.color ?? gw.text,
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                <LineLabel line={line} />
              </div>
              {line.cells && phone.notes && (
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '0 10px',
                    marginTop: 2,
                    fontSize: 12.5,
                    fontWeight: 500,
                    color: gw.muted,
                  }}
                >
                  {phone.notes.map(column => (
                    <span key={column} style={{ whiteSpace: 'nowrap' }}>
                      {headers[column + 1]} {line.cells?.[column]}
                    </span>
                  ))}
                </div>
              )}
            </div>
            {line.cells && (
              <div
                style={{
                  flexShrink: 0,
                  textAlign: 'right',
                  fontWeight: isStrong ? 700 : 600,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {line.cells[phone.main]}
                {under != null && (
                  <div style={{ fontSize: 12.5, marginTop: 2 }}>{under}</div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
