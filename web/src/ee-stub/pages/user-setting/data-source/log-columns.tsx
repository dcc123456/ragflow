import type { IDataSourceLog } from '@/pages/user-setting/data-source/interface';
import type { ColumnDef } from '@tanstack/react-table';

/**
 * Enterprise seam for extra data-source log columns. Open source has no sync
 * logs, so the shared table renders only its own columns.
 */
export const DataSourceLogExtraColumns: ColumnDef<IDataSourceLog>[] = [];
