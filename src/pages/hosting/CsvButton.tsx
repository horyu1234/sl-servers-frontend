import React from 'react';
import { Download } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { hostingCsv } from '../../lib/hosting';

interface Props {
  name: string;
  rows: () => string[][];
  disabled?: boolean;
}

export function CsvButton({ name, rows, disabled }: Props) {
  function download() {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([hostingCsv(rows())], { type: 'text/csv;charset=utf-8' }));
    link.download = 'hosting-' + name + '.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  return <Button variant="outline" size="sm" disabled={disabled} onClick={download}><Download />CSV</Button>;
}
