import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';

@Component({
  selector: 'app-rename-dialog',
  imports: [FormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule],
  template: `
    <h2 mat-dialog-title>Rinomina unità</h2>
    <mat-dialog-content>
      <mat-form-field appearance="outline" class="full">
        <mat-label>Nome</mat-label>
        <input matInput [(ngModel)]="name" (keyup.enter)="name().trim() && ref.close(name())" cdkFocusInitial />
      </mat-form-field>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>Annulla</button>
      <button mat-flat-button [mat-dialog-close]="name()" [disabled]="!name().trim()">Salva</button>
    </mat-dialog-actions>
  `,
  styles: `.full { width: 100%; margin-top: 8px; }`,
})
export class RenameDialog {
  protected readonly name = signal<string>(inject(MAT_DIALOG_DATA));
  protected readonly ref = inject(MatDialogRef<RenameDialog, string>);
}
