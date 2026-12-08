// Jenkins pipeline: source -> build jar -> test -> deploy to EC2.
// Every branch and pull request is built and tested. A green build of `main` is deployed
// automatically by scripts/ci-deploy.sh (upload, install, smoke test, roll back on failure).
//
// Use a Multibranch Pipeline job: `branch 'main'` only works there.
// The Jenkins agent needs JDK 25, Docker (the tests use Testcontainers) and AWS CLI v2.
// Jenkins credentials (kind "Secret text"): aws-access-key-id and aws-secret-access-key, for an
// IAM user that has only the permissions in deploy/iam/github-deploy-policy.json.
//
// Local setup: jenkins/docker-compose.yml, see docs/JENKINS-SETUP.md.

pipeline {
    agent any

    parameters {
        string(name: 'S3_BUCKET', defaultValue: '', trim: true,
               description: 'Bucket for the release jar. Blank means notes-app-<account-id>')
    }

    options {
        timestamps()
        timeout(time: 30, unit: 'MINUTES')
        disableConcurrentBuilds()
        buildDiscarder(logRotator(numToKeepStr: '10', artifactNumToKeepStr: '3'))
    }

    environment {
        AWS_REGION = 'us-east-1'
    }

    stages {
        stage('Check tools') {
            steps {
                sh '''
                    java -version
                    docker info --format 'Docker {{.ServerVersion}}'
                '''
            }
        }

        // "Source" is the "Declarative: Checkout SCM" stage that Jenkins adds by itself.
        stage('Build jar') {
            steps {
                sh './gradlew --no-daemon clean bootJar'
            }
        }

        stage('Test') {
            steps {
                sh './gradlew --no-daemon check'
            }
            post {
                always {
                    junit testResults: 'build/test-results/test/*.xml', allowEmptyResults: true
                }
                success {
                    // The jar that gets deployed: built once, never rebuilt later.
                    archiveArtifacts artifacts: 'build/libs/notes-app.jar', fingerprint: true
                }
            }
        }

        stage('Docker image') {
            // Only on main, and only in a Multibranch Pipeline job (that's where `branch` works).
            // Proves the Dockerfile still builds; nothing is pushed anywhere.
            when { branch 'main' }
            steps {
                sh 'docker build -t notes-app:${BUILD_NUMBER} -t notes-app:latest .'
            }
        }

        stage('Deploy to EC2') {
            // Runs only if every stage above passed.
            when { branch 'main' }
            steps {
                withCredentials([
                    string(credentialsId: 'aws-access-key-id', variable: 'AWS_ACCESS_KEY_ID'),
                    string(credentialsId: 'aws-secret-access-key', variable: 'AWS_SECRET_ACCESS_KEY')
                ]) {
                    // Single quotes on purpose: the shell expands the variable, not Groovy.
                    sh './scripts/ci-deploy.sh "${S3_BUCKET:-}"'
                }
            }
        }
    }
}
