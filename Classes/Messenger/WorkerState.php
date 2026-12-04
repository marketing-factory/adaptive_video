<?php

declare(strict_types=1);

namespace Mfd\AdaptiveVideo\Messenger;

use Mfd\AdaptiveVideo\Domain\Model\Version;
use Symfony\Component\Messenger\Event\WorkerRunningEvent;
use Symfony\Component\Messenger\Event\WorkerStartedEvent;
use TYPO3\CMS\Core\Attribute\AsEventListener;

/**
 * Knows when the running messenger worker started and stops it on request.
 *
 * A worker keeps the configuration it was started with. A version created
 * after the worker started was created with the current configuration, so a
 * profile mismatch then means the worker is outdated (e.g. after a deployment
 * without worker restart), not the version.
 */
final class WorkerState
{
    private ?int $startedAt = null;
    private bool $stopRequested = false;

    #[AsEventListener('adaptive-video/worker-started')]
    public function onWorkerStarted(WorkerStartedEvent $event): void
    {
        $this->startedAt = time();
    }

    #[AsEventListener('adaptive-video/worker-running')]
    public function onWorkerRunning(WorkerRunningEvent $event): void
    {
        if ($this->stopRequested) {
            $event->getWorker()->stop();
        }
    }

    /**
     * Only true inside a worker. Versions created in the same second as the
     * worker started are not considered newer, so a restarted worker cannot
     * end up in a restart loop.
     */
    public function isOutdatedFor(Version $version): bool
    {
        return $this->startedAt !== null && $version->createdAt > $this->startedAt;
    }

    /**
     * Stops the worker after the current message. A process manager or cron
     * job starts it again with the current configuration.
     */
    public function requestStop(): void
    {
        $this->stopRequested = true;
    }

    public function isStopRequested(): bool
    {
        return $this->stopRequested;
    }
}
