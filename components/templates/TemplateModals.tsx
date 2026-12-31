import React from 'react';
import type {
  PublicTemplateRecord,
  UserTemplateRecord,
} from '../../services/templateService';
import type { LoadableTemplate } from '../../utils/templateItemUtils';
import PublishTemplateModal from '../PublishTemplateModal';

interface TemplateModalsProps {
  userId?: string;
  editingTemplate: UserTemplateRecord | null;
  forkTemplate: LoadableTemplate | null;
  publicById: Map<string, PublicTemplateRecord>;
  forkedPublicIds: Set<string>;
  onCloseEdit: () => void;
  onCloseFork: () => void;
  onUpdated: (updated: UserTemplateRecord, nextCreatorName?: string | null) => void;
  onForked: (record: UserTemplateRecord, sourcePublicId?: string) => void;
}

const TemplateModals: React.FC<TemplateModalsProps> = ({
  userId,
  editingTemplate,
  forkTemplate,
  publicById,
  forkedPublicIds,
  onCloseEdit,
  onCloseFork,
  onUpdated,
  onForked,
}) => (
  <>
    {editingTemplate && (
      <PublishTemplateModal
        isOpen={Boolean(editingTemplate)}
        onClose={onCloseEdit}
        userId={userId}
        editingTemplate={editingTemplate}
        editingCreatorName={
          editingTemplate.publicTemplateId
            ? publicById.get(editingTemplate.publicTemplateId)?.creatorName
            : undefined
        }
        initialTitle={editingTemplate.title}
        initialFileName={editingTemplate.fileName}
        initialTags={editingTemplate.tags}
        kind={editingTemplate.kind}
        language={editingTemplate.language}
        content={editingTemplate.content}
        onUpdated={onUpdated}
      />
    )}
    {forkTemplate && (
      <PublishTemplateModal
        isOpen={Boolean(forkTemplate)}
        onClose={onCloseFork}
        userId={userId}
        forkedFromId={forkTemplate.publicTemplateId}
        alreadyForked={
          forkTemplate.publicTemplateId
            ? forkedPublicIds.has(forkTemplate.publicTemplateId)
            : false
        }
        modeLabel={
          forkTemplate.publicTemplateId ? 'Fork to My Templates' : 'Duplicate to My Templates'
        }
        initialTitle={
          forkTemplate.publicTemplateId ? forkTemplate.title : `${forkTemplate.title} Copy`
        }
        initialFileName={forkTemplate.fileName}
        initialSummary={forkTemplate.summary}
        initialFollowUpHint={forkTemplate.followUpHint}
        initialCategory={forkTemplate.category}
        initialTags={forkTemplate.tags}
        kind={forkTemplate.kind}
        language={forkTemplate.language}
        content={forkTemplate.content}
        onPublished={(record) => onForked(record, forkTemplate.publicTemplateId)}
      />
    )}
  </>
);

export default TemplateModals;
