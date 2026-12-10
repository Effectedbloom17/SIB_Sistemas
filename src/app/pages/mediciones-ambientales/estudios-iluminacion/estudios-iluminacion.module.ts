import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule, Routes } from '@angular/router';
import { RoleGuard } from '../../../guards/role.guard';
import { EstudiosIluminacionComponent } from './estudios-iluminacion.component';

const routes: Routes = [
  {
    path: '',
    component: EstudiosIluminacionComponent,
    canActivate: [RoleGuard],
    data: { roles: ['administrador', 'ambiental', 'mediciones'] }
  }
];

@NgModule({
  imports: [CommonModule, FormsModule, RouterModule.forChild(routes)],
  declarations: [EstudiosIluminacionComponent]
})
export class EstudiosIluminacionModule {}
