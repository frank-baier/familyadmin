'use client';

import { useMemo, useState } from 'react';
import { Button, Icon, IconButton } from '@familyadmin/shared/foundation/Design';
import type { NoteNode } from '@/lib/notes';

const ROOT_DROP_ZONE = '__root__';

interface NoteTreeProps {
  nodes: NoteNode[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onAddChild: (parentId: string | null) => void;
  onDelete: (id: string) => void;
  onMove: (nodeId: string, newParentId: string | null) => void;
}

export function NoteTree({ nodes, selectedId, onSelect, onAddChild, onDelete, onMove }: NoteTreeProps) {
  const childrenByParent = useMemo(() => {
    const map = new Map<string | null, NoteNode[]>();
    for (const node of nodes) {
      const list = map.get(node.parentId) ?? [];
      list.push(node);
      map.set(node.parentId, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.position - b.position);
    }
    return map;
  }, [nodes]);

  const roots = childrenByParent.get(null) ?? [];
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  function handleDrop(newParentId: string | null) {
    if (draggingId && draggingId !== newParentId) {
      onMove(draggingId, newParentId);
    }
    setDraggingId(null);
    setDragOverId(null);
  }

  return (
    <div className="ds-stack">
      {roots.length === 0 ? <p className="ds-muted">Noch keine Notizen in dieser Kategorie.</p> : (
        <ul role="tree" aria-label="Notizen" className="fa-card fa-tree fa-drop" data-over={dragOverId === ROOT_DROP_ZONE || undefined}
          onDragOver={(e) => { e.preventDefault(); setDragOverId(ROOT_DROP_ZONE); }}
          onDragLeave={() => setDragOverId((id) => (id === ROOT_DROP_ZONE ? null : id))}
          onDrop={(e) => { e.preventDefault(); handleDrop(null); }}>
          {roots.map((node) => (
            <NoteTreeItem key={node.id} node={node} depth={0} childrenByParent={childrenByParent} selectedId={selectedId}
              onSelect={onSelect} onAddChild={onAddChild} onDelete={onDelete} draggingId={draggingId} setDraggingId={setDraggingId}
              dragOverId={dragOverId} setDragOverId={setDragOverId} onDropNode={handleDrop} />
          ))}
        </ul>
      )}
      <Button icon="plus" onClick={() => onAddChild(null)}>Neue Notiz</Button>
    </div>
  );
}

interface NoteTreeItemProps {
  node: NoteNode;
  depth: number;
  childrenByParent: Map<string | null, NoteNode[]>;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onAddChild: (parentId: string | null) => void;
  onDelete: (id: string) => void;
  draggingId: string | null;
  setDraggingId: (id: string | null) => void;
  dragOverId: string | null;
  setDragOverId: (id: string | null | ((prev: string | null) => string | null)) => void;
  onDropNode: (newParentId: string | null) => void;
}

function NoteTreeItem({
  node, depth, childrenByParent, selectedId, onSelect, onAddChild, onDelete,
  draggingId, setDraggingId, dragOverId, setDragOverId, onDropNode,
}: NoteTreeItemProps) {
  const kids = childrenByParent.get(node.id) ?? [];
  const [expanded, setExpanded] = useState(false);
  const isSelected = selectedId === node.id;

  return (
    <li role="treeitem" aria-selected={isSelected} aria-expanded={kids.length > 0 ? expanded : undefined}>
      <div className="fa-tree__row" style={{ '--depth': depth } as React.CSSProperties} draggable
        data-selected={isSelected || undefined} data-dragging={draggingId === node.id || undefined} data-over={dragOverId === node.id || undefined}
        onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', node.id); setDraggingId(node.id); }}
        onDragEnd={() => setDraggingId(null)}
        onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'move'; setDragOverId(node.id); }}
        onDragLeave={() => setDragOverId((id) => (id === node.id ? null : id))}
        onDrop={(e) => { e.preventDefault(); e.stopPropagation(); onDropNode(node.id); }}>
        {kids.length > 0 ? (
          <button type="button" className="fa-tree__fold" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
            aria-label={`„${node.name}“ ${expanded ? 'einklappen' : 'ausklappen'}`}><Icon name="chevD" /></button>
        ) : <span className="fa-tree__fold" />}
        <button type="button" className="fa-tree__name" onClick={() => onSelect(node.id)}>{node.name}</button>
        <IconButton label={`Unternotiz zu „${node.name}“`} icon="plus" onClick={() => { setExpanded(true); onAddChild(node.id); }} />
        <IconButton label={`„${node.name}“ löschen`} icon="trash" onClick={() => onDelete(node.id)} />
      </div>
      {expanded && kids.length > 0 && (
        <ul role="group">
          {kids.map((child) => (
            <NoteTreeItem key={child.id} node={child} depth={depth + 1} childrenByParent={childrenByParent} selectedId={selectedId}
              onSelect={onSelect} onAddChild={onAddChild} onDelete={onDelete} draggingId={draggingId} setDraggingId={setDraggingId}
              dragOverId={dragOverId} setDragOverId={setDragOverId} onDropNode={onDropNode} />
          ))}
        </ul>
      )}
    </li>
  );
}
