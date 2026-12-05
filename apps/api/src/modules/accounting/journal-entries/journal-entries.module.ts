import { Module } from '@nestjs/common';

import { AuthModule } from '../../auth/auth.module.js';

import {
  JournalEntriesController,
} from './journal-entries.controller.js';

import {
  JournalEntriesService,
} from './journal-entries.service.js';

@Module({
  imports: [AuthModule],
  controllers: [JournalEntriesController],
  providers: [JournalEntriesService],
  exports: [JournalEntriesService],
})
export class JournalEntriesModule {}
